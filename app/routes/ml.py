import io
import joblib
from typing import Literal

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from uuid import uuid4

from app.auth import AuthenticatedUser, require_active_user
from app.database import get_supabase_admin
from app.services.ml import (
    calculate_permutation_importance,
    prepare_supervised_holdout,
    train_clustering,
    train_supervised,
)


router = APIRouter(prefix="/ml", tags=["machine-learning"])


class TrainRequest(BaseModel):
    dataset_id: str
    name: str = Field(min_length=1, max_length=120)
    problem_type: str = Field(pattern="^(regression|classification|clustering)$")
    algorithm: str
    features: list[str] = Field(min_length=1)
    target: str | None = None
    test_size: float = 0.2
    random_state: int = 42
    clusters: int = 3


class PredictRequest(BaseModel):
    model_id: str
    input_rows: list[dict] = Field(min_length=1, max_length=1000)


class FeatureImportanceItem(BaseModel):
    feature: str
    importance: float
    std: float


class FeatureImportanceResponse(BaseModel):
    model_id: str
    items: list[FeatureImportanceItem]
    method: Literal["permutation_importance"]
    scoring: Literal["r2", "accuracy"]
    evaluation_rows: int
    sample_size: int


class ActualVsPredictedItem(BaseModel):
    actual: float
    predicted: float


class ActualVsPredictedResponse(BaseModel):
    model_id: str
    target: str | None
    items: list[ActualVsPredictedItem]
    evaluation_rows: int
    sample_size: int


def _load_model_evaluation(
    client,
    model_id: str,
    user_id: str,
    required_problem_type: str | None = None,
):
    model_result = (
        client.table("machine_learning_models")
        .select("*")
        .eq("id", model_id)
        .eq("owner_id", user_id)
        .maybe_single()
        .execute()
    )
    model = model_result.data
    if not model:
        raise HTTPException(status_code=404, detail="Model not found")
    if model.get("problem_type") not in {"regression", "classification"}:
        raise HTTPException(
            status_code=422,
            detail="Evaluation charts are available only for supervised models",
        )
    if required_problem_type and model["problem_type"] != required_problem_type:
        raise HTTPException(
            status_code=422,
            detail=f"This chart is available only for {required_problem_type} models",
        )
    if not model.get("dataset_id") or not model.get("artifact_path"):
        raise HTTPException(
            status_code=409,
            detail="The model's training dataset or artifact is no longer available",
        )

    dataset_result = (
        client.table("datasets")
        .select("*")
        .eq("id", model["dataset_id"])
        .eq("owner_id", user_id)
        .is_("deleted_at", "null")
        .maybe_single()
        .execute()
    )
    dataset = dataset_result.data
    if not dataset:
        raise HTTPException(
            status_code=409,
            detail="The model's training dataset is no longer available",
        )

    try:
        contents = client.storage.from_("predicta-datasets").download(dataset["storage_path"])
        frame = pd.read_csv(io.BytesIO(contents))
    except (pd.errors.ParserError, pd.errors.EmptyDataError, UnicodeDecodeError) as exc:
        raise HTTPException(
            status_code=422,
            detail="The model's training dataset cannot be read",
        ) from exc

    pipeline_bytes = client.storage.from_("predicta-models").download(model["artifact_path"])
    pipeline = joblib.load(io.BytesIO(pipeline_bytes))
    try:
        X_test, y_test = prepare_supervised_holdout(frame, model.get("metadata") or {})
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return model, pipeline, X_test, y_test


@router.post("/train")
def train_model(
    request: TrainRequest,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    dataset_result = (
        client.table("datasets")
        .select("*")
        .eq("id", request.dataset_id)
        .eq("owner_id", user.id)
        .is_("deleted_at", "null")
        .maybe_single()
        .execute()
    )
    dataset = dataset_result.data
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")

    try:
        data = client.storage.from_("predicta-datasets").download(dataset["storage_path"])
        frame = pd.read_csv(io.BytesIO(data))
        if request.problem_type == "clustering":
            artifact, metrics, metadata = train_clustering(
                frame, request.features, request.clusters, request.random_state
            )
        else:
            if not request.target:
                raise ValueError("Target column is required")
            artifact, metrics, metadata = train_supervised(
                frame,
                request.problem_type,
                request.target,
                request.features,
                request.algorithm,
                request.test_size,
                request.random_state,
            )
    except (pd.errors.ParserError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    model_id = str(uuid4())
    artifact_path = f"{user.id}/{model_id}/model.joblib"
    client.storage.from_("predicta-models").upload(
        artifact_path,
        artifact,
        {"content-type": "application/octet-stream", "upsert": "false"},
    )
    model = client.table("machine_learning_models").insert({
        "id": model_id,
        "owner_id": user.id,
        "dataset_id": request.dataset_id,
        "name": request.name,
        "problem_type": request.problem_type,
        "algorithm": request.algorithm if request.problem_type != "clustering" else "kmeans",
        "artifact_path": artifact_path,
        "feature_schema": [{"name": name} for name in request.features],
        "metadata": metadata,
    }).execute().data[0]
    run = client.table("model_training_runs").insert({
        "model_id": model_id,
        "owner_id": user.id,
        "status": "completed",
        "metrics": metrics,
        "parameters": request.model_dump(exclude={"dataset_id", "name"}),
    }).execute().data[0]
    return {"model": model, "training_run": run, "metrics": metrics, "limitations": "Results indicate held-out data performance only and do not guarantee future accuracy."}


@router.get("/models")
def list_models(user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("machine_learning_models")
        .select("*")
        .eq("owner_id", user.id)
        .order("created_at", desc=True)
        .execute()
    )
    return {"items": result.data}


@router.get("/models/{model_id}/runs")
def model_training_runs(
    model_id: str,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    model = (
        client.table("machine_learning_models").select("id")
        .eq("id", model_id).eq("owner_id", user.id).maybe_single().execute()
    )
    if not model.data:
        raise HTTPException(status_code=404, detail="Model not found")
    runs = (
        client.table("model_training_runs").select("*")
        .eq("model_id", model_id).eq("owner_id", user.id)
        .order("created_at", desc=True).execute()
    )
    return {"items": runs.data}


@router.get(
    "/models/{model_id}/feature-importance",
    response_model=FeatureImportanceResponse,
)
def model_feature_importance(
    model_id: str,
    sample_size: int = Query(default=1000, ge=100, le=5000),
    user: AuthenticatedUser = Depends(require_active_user),
) -> FeatureImportanceResponse:
    client = get_supabase_admin()
    model, pipeline, X_test, y_test = _load_model_evaluation(client, model_id, user.id)
    if len(X_test) < 2:
        raise HTTPException(
            status_code=422,
            detail="At least two evaluation rows are required for feature importance",
        )
    sample_count = min(sample_size, len(X_test))
    X_sample = X_test.sample(n=sample_count, random_state=42)
    y_sample = y_test.loc[X_sample.index]
    items = calculate_permutation_importance(
        pipeline,
        X_sample,
        y_sample,
        model["problem_type"],
    )
    return FeatureImportanceResponse(
        model_id=model_id,
        items=items,
        method="permutation_importance",
        scoring="r2" if model["problem_type"] == "regression" else "accuracy",
        evaluation_rows=len(X_test),
        sample_size=sample_count,
    )


@router.get(
    "/models/{model_id}/actual-vs-predicted",
    response_model=ActualVsPredictedResponse,
)
def model_actual_vs_predicted(
    model_id: str,
    sample_size: int = Query(default=1000, ge=100, le=5000),
    user: AuthenticatedUser = Depends(require_active_user),
) -> ActualVsPredictedResponse:
    client = get_supabase_admin()
    model, pipeline, X_test, y_test = _load_model_evaluation(
        client,
        model_id,
        user.id,
        required_problem_type="regression",
    )

    sample_count = min(sample_size, len(X_test))
    X_sample = X_test.sample(n=sample_count, random_state=42)
    actual = y_test.loc[X_sample.index].tolist()
    predicted = pipeline.predict(X_sample).tolist()
    return ActualVsPredictedResponse(
        model_id=model_id,
        target=(model.get("metadata") or {}).get("target"),
        items=[
            {"actual": actual_value, "predicted": predicted_value}
            for actual_value, predicted_value in zip(actual, predicted)
        ],
        evaluation_rows=len(X_test),
        sample_size=sample_count,
    )


@router.delete("/models/{model_id}")
def delete_model(
    model_id: str,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    model = (
        client.table("machine_learning_models").select("*")
        .eq("id", model_id).eq("owner_id", user.id).maybe_single().execute().data
    )
    if not model:
        raise HTTPException(status_code=404, detail="Model not found")
    client.table("machine_learning_models").delete().eq("id", model_id).eq("owner_id", user.id).execute()
    if model.get("artifact_path"):
        client.storage.from_("predicta-models").remove([model["artifact_path"]])
    return {"deleted": True, "model_id": model_id}


@router.post("/predict")
def predict(
    request: PredictRequest,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    model_result = (
        client.table("machine_learning_models")
        .select("*")
        .eq("id", request.model_id)
        .eq("owner_id", user.id)
        .maybe_single()
        .execute()
    )
    model = model_result.data
    if not model:
        raise HTTPException(status_code=404, detail="Model not found")

    artifact = client.storage.from_("predicta-models").download(model["artifact_path"])
    import joblib
    pipeline = joblib.load(io.BytesIO(artifact))
    features = [item["name"] for item in model["feature_schema"]]
    frame = pd.DataFrame(request.input_rows)
    missing = [name for name in features if name not in frame.columns]
    if missing:
        raise HTTPException(status_code=400, detail=f"Missing prediction features: {', '.join(missing)}")

    predictions = pipeline.predict(frame[features]).tolist()
    result = client.table("prediction_results").insert({
        "owner_id": user.id,
        "model_id": request.model_id,
        "input_payload": {"rows": request.input_rows},
        "predictions": {"values": predictions},
    }).execute().data[0]
    return {"prediction_id": result["id"], "predictions": predictions}


@router.get("/predictions")
def list_predictions(user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("prediction_results")
        .select("*")
        .eq("owner_id", user.id)
        .order("created_at", desc=True)
        .execute()
    )
    return {"items": result.data}
