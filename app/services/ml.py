import io
from typing import Literal

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression, Ridge, Lasso, LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    silhouette_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
from sklearn.neighbors import KNeighborsClassifier
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.inspection import permutation_importance


REGRESSORS = {
    "linear": LinearRegression,
    "ridge": Ridge,
    "lasso": Lasso,
    "decision_tree": DecisionTreeRegressor,
    "random_forest": RandomForestRegressor,
}

CLASSIFIERS = {
    "logistic": LogisticRegression,
    "decision_tree": DecisionTreeClassifier,
    "random_forest": RandomForestClassifier,
    "svm": SVC,
    "knn": KNeighborsClassifier,
}


def prepare_supervised_holdout(
    frame: pd.DataFrame,
    metadata: dict,
) -> tuple[pd.DataFrame, pd.Series]:
    target = metadata.get("target")
    features = metadata.get("features")
    problem_type = metadata.get("problem_type")
    if problem_type not in {"regression", "classification"}:
        raise ValueError("Chart data is available only for supervised models")
    if not isinstance(target, str) or not isinstance(features, list) or not features:
        raise ValueError("Model training metadata is incomplete")
    if target not in frame.columns:
        raise ValueError("The model target column is not present in the training dataset")
    missing_features = [name for name in features if name not in frame.columns]
    if missing_features:
        raise ValueError(f"Model feature columns are missing: {', '.join(missing_features)}")

    X = frame[features].copy()
    y = frame[target].dropna()
    X = X.loc[y.index]
    if len(X) < 2:
        raise ValueError("Not enough complete rows to calculate evaluation charts")

    categorical_features = [
        column for column in X.columns
        if column not in X.select_dtypes(include=["number"]).columns
    ]
    if categorical_features:
        X[categorical_features] = X[categorical_features].astype(str)

    test_size = metadata.get("test_size")
    random_state = metadata.get("random_state")
    if not isinstance(test_size, (int, float)) or not isinstance(random_state, int):
        raise ValueError("Model evaluation settings are missing")
    stratify = y if problem_type == "classification" and y.nunique() > 1 else None
    _, X_test, _, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        random_state=random_state,
        stratify=stratify,
    )
    return X_test, y_test


def calculate_permutation_importance(
    pipeline,
    X: pd.DataFrame,
    y: pd.Series,
    problem_type: str,
) -> list[dict]:
    scoring = "r2" if problem_type == "regression" else "accuracy"
    result = permutation_importance(
        pipeline,
        X,
        y,
        scoring=scoring,
        n_repeats=5,
        random_state=42,
    )
    return sorted(
        [
            {
                "feature": feature,
                "importance": float(importance),
                "std": float(std),
            }
            for feature, importance, std in zip(
                X.columns,
                result.importances_mean,
                result.importances_std,
            )
        ],
        key=lambda item: item["importance"],
        reverse=True,
    )


def train_supervised(
    frame: pd.DataFrame,
    problem_type: Literal["regression", "classification"],
    target: str,
    features: list[str],
    algorithm: str,
    test_size: float = 0.2,
    random_state: int = 42,
) -> tuple[bytes, dict, dict]:
    if target not in frame.columns:
        raise ValueError("Target column was not found")
    missing_features = [name for name in features if name not in frame.columns]
    if missing_features:
        raise ValueError(f"Feature columns were not found: {', '.join(missing_features)}")
    if target in features:
        raise ValueError("Target column cannot also be an input feature")
    if not 0.05 <= test_size < 0.5:
        raise ValueError("test_size must be between 0.05 and less than 0.5")

    X = frame[features].copy()
    y = frame[target].copy()
    y = y.dropna()
    X = X.loc[y.index]

    if X.empty or len(X) < 10:
        raise ValueError("At least 10 complete rows are required")

    numeric_features = X.select_dtypes(include=["number"]).columns.tolist()
    categorical_features = [column for column in X.columns if column not in numeric_features]

    numeric = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
    ])
    categorical = Pipeline([
        ("imputer", SimpleImputer(strategy="most_frequent")),
    ])
    transformers = []
    if numeric_features:
        transformers.append(("numeric", numeric, numeric_features))
    if categorical_features:
        X[categorical_features] = X[categorical_features].astype(str)
        categorical = Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", __import__("sklearn.preprocessing", fromlist=["OneHotEncoder"]).OneHotEncoder(handle_unknown="ignore")),
        ])
        transformers.append(("categorical", categorical, categorical_features))

    preprocessor = ColumnTransformer(transformers)
    registry = REGRESSORS if problem_type == "regression" else CLASSIFIERS
    if algorithm not in registry:
        raise ValueError("Unsupported algorithm")
    estimator = registry[algorithm]()

    pipeline = Pipeline([
        ("preprocessor", preprocessor),
        ("model", estimator),
    ])

    stratify = y if problem_type == "classification" and y.nunique() > 1 else None
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        random_state=random_state,
        stratify=stratify,
    )
    pipeline.fit(X_train, y_train)
    predictions = pipeline.predict(X_test)

    if problem_type == "regression":
        metrics = {
            "mae": float(mean_absolute_error(y_test, predictions)),
            "mse": float(mean_squared_error(y_test, predictions)),
            "rmse": float(mean_squared_error(y_test, predictions) ** 0.5),
            "r2": float(r2_score(y_test, predictions)),
        }
    else:
        labels = sorted([str(value) for value in y.dropna().unique()])
        metrics = {
            "accuracy": float(accuracy_score(y_test, predictions)),
            "precision": float(precision_score(y_test, predictions, average="weighted", zero_division=0)),
            "recall": float(recall_score(y_test, predictions, average="weighted", zero_division=0)),
            "f1": float(f1_score(y_test, predictions, average="weighted", zero_division=0)),
            "confusion_matrix": confusion_matrix(y_test, predictions, labels=np.unique(y)).tolist(),
            "labels": labels,
        }

    buffer = io.BytesIO()
    joblib.dump(pipeline, buffer)
    metadata = {
        "problem_type": problem_type,
        "algorithm": algorithm,
        "target": target,
        "features": features,
        "feature_types": {
            "numerical": numeric_features,
            "categorical": categorical_features,
        },
        "test_size": test_size,
        "random_state": random_state,
        "training_rows": int(len(X_train)),
        "evaluation_rows": int(len(X_test)),
    }
    return buffer.getvalue(), metrics, metadata


def train_clustering(
    frame: pd.DataFrame,
    features: list[str],
    clusters: int = 3,
    random_state: int = 42,
) -> tuple[bytes, dict, dict]:
    missing_features = [name for name in features if name not in frame.columns]
    if missing_features:
        raise ValueError(f"Feature columns were not found: {', '.join(missing_features)}")
    if not 2 <= clusters < len(frame):
        raise ValueError("cluster count must be at least 2 and below the row count")

    X = frame[features].select_dtypes(include=["number"]).copy()
    if X.shape[1] != len(features):
        raise ValueError("K-Means clustering requires only numerical feature columns")
    X = X.dropna()
    if len(X) < clusters + 1:
        raise ValueError("Not enough complete rows for clustering")

    pipeline = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
        ("model", KMeans(n_clusters=clusters, random_state=random_state, n_init=10)),
    ])
    pipeline.fit(X)
    labels = pipeline.named_steps["model"].labels_
    metrics = {"silhouette_score": float(silhouette_score(pipeline.named_steps["scaler"].transform(pipeline.named_steps["imputer"].transform(X)), labels))}

    buffer = io.BytesIO()
    joblib.dump(pipeline, buffer)
    metadata = {
        "problem_type": "clustering",
        "algorithm": "kmeans",
        "features": features,
        "clusters": clusters,
        "random_state": random_state,
        "training_rows": int(len(X)),
    }
    return buffer.getvalue(), metrics, metadata
