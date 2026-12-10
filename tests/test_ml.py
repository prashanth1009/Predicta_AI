import io

import joblib
import pandas as pd

from app.services.ml import (
    calculate_permutation_importance,
    prepare_supervised_holdout,
    train_clustering,
    train_supervised,
)


def test_train_linear_regression():
    frame = pd.DataFrame({
        "feature": list(range(20)),
        "target": [value * 2 + 1 for value in range(20)],
    })
    artifact, metrics, metadata = train_supervised(
        frame,
        "regression",
        "target",
        ["feature"],
        "linear",
        test_size=0.2,
    )
    assert artifact
    assert "mae" in metrics
    assert "rmse" in metrics
    assert metadata["training_rows"] + metadata["evaluation_rows"] == 20


def test_train_kmeans():
    frame = pd.DataFrame({
        "x": list(range(12)),
        "y": [value * 2 for value in range(12)],
    })
    artifact, metrics, metadata = train_clustering(
        frame,
        ["x", "y"],
        clusters=3,
    )
    assert artifact
    assert "silhouette_score" in metrics
    assert metadata["clusters"] == 3


def test_supervised_chart_data_uses_the_saved_evaluation_split():
    frame = pd.DataFrame({
        "feature": list(range(50)),
        "target": [value * 2 + 1 for value in range(50)],
    })
    artifact, _, metadata = train_supervised(
        frame,
        "regression",
        "target",
        ["feature"],
        "linear",
        test_size=0.2,
        random_state=17,
    )
    pipeline = joblib.load(io.BytesIO(artifact))

    X_test, y_test = prepare_supervised_holdout(frame, metadata)
    predicted = pipeline.predict(X_test)
    importance = calculate_permutation_importance(
        pipeline,
        X_test,
        y_test,
        "regression",
    )

    assert len(X_test) == metadata["evaluation_rows"]
    assert predicted.shape[0] == y_test.shape[0]
    assert importance[0]["feature"] == "feature"
    assert importance[0]["importance"] > 0
