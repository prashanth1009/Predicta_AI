import pytest
from pydantic import ValidationError

from app.routes.profiles import ProfileUpdate


def test_profile_update_allows_only_permitted_fields():
    update = ProfileUpdate(full_name="  Analyst  ", avatar_url="https://cdn.example.com/avatar.png")
    assert update.full_name == "Analyst"
    assert update.avatar_url == "https://cdn.example.com/avatar.png"


def test_profile_update_rejects_protected_fields():
    with pytest.raises(ValidationError):
        ProfileUpdate(role="admin")


def test_profile_update_rejects_non_https_avatar():
    with pytest.raises(ValidationError):
        ProfileUpdate(avatar_url="javascript:alert(1)")
