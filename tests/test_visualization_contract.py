import pytest
from pydantic import ValidationError

from app.routes.visualizations import VisualizationCreate


def test_visualization_schema_rejects_unknown_fields():
    with pytest.raises(ValidationError):
        VisualizationCreate(
            name="Chart",
            chart_type="bar",
            owner_id="attacker-controlled",
        )


def test_visualization_schema_accepts_saved_config():
    value = VisualizationCreate(
        name="Revenue by month",
        chart_type="bar",
        dataset_id="dataset-id",
        configuration={"x": "month", "y": "revenue"},
    )
    assert value.configuration["x"] == "month"
