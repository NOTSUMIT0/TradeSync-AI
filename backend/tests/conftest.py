import os
import shutil
import uuid
from collections.abc import Generator
from pathlib import Path

import pytest

TEST_ROOT = Path("/tmp/opencode/tradesync_tests")
TEST_ROOT.mkdir(parents=True, exist_ok=True)
DB_PATH = TEST_ROOT / "test.db"
STORAGE_PATH = TEST_ROOT / "documents"
STORAGE_PATH.mkdir(parents=True, exist_ok=True)

os.environ["DATABASE_URL"] = f"sqlite+pysqlite:///{DB_PATH}"
os.environ["DOCUMENT_STORAGE_DIR"] = str(STORAGE_PATH)
os.environ["ENVIRONMENT"] = "testing"
os.environ["AUTO_CREATE_TABLES"] = "true"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-at-least-32-bytes-long-123456"
os.environ["EXTRACTION_NLP_ENABLED"] = "true"
os.environ["EXTRACTION_OCR_ENABLED"] = "true"
os.environ["REQUIRE_DUAL_APPROVAL"] = "true"
os.environ["MATCHING_PRICE_TOLERANCE_PCT"] = "0.1"
os.environ["MATCHING_MIN_CANDIDATE_SCORE"] = "0.55"

from fastapi.testclient import TestClient  # noqa: E402

import app.db.models  # noqa: E402, F401
from app.core.config import get_settings  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.models import User  # noqa: E402
from app.db.session import get_engine, get_sessionmaker  # noqa: E402
from app.main import app  # noqa: E402
from app.models.enums import UserRole  # noqa: E402

get_settings.cache_clear()


@pytest.fixture(autouse=True)
def reset_database() -> Generator[None, None, None]:
    engine = get_engine()
    engine.dispose()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    engine.dispose()
    if STORAGE_PATH.exists():
        shutil.rmtree(STORAGE_PATH)
    STORAGE_PATH.mkdir(parents=True, exist_ok=True)
    yield


@pytest.fixture
def client() -> Generator[TestClient, None, None]:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def create_user():
    def _create(
        role: UserRole | str = UserRole.ANALYST,
        *,
        email: str | None = None,
        password: str = "password123",
        full_name: str | None = None,
    ) -> dict[str, str]:
        role_value = role.value if isinstance(role, UserRole) else role
        resolved_email = (
            email or f"{role_value}-{uuid.uuid4().hex[:8]}@tradesync.example"
        )
        session = get_sessionmaker()()
        try:
            user = User(
                email=resolved_email.lower(),
                hashed_password=hash_password(password),
                full_name=full_name or f"Test {role_value}",
                role=role_value,
                is_active=True,
            )
            session.add(user)
            session.commit()
            return {
                "id": str(user.id),
                "email": user.email,
                "password": password,
                "role": role_value,
                "full_name": user.full_name,
            }
        finally:
            session.close()

    return _create


@pytest.fixture
def auth_user(client: TestClient, create_user):
    def _auth(
        role: UserRole | str = UserRole.ANALYST,
        *,
        email: str | None = None,
        full_name: str | None = None,
    ) -> dict[str, object]:
        created = create_user(role, email=email, full_name=full_name)
        response = client.post(
            "/api/v1/auth/login",
            json={"email": created["email"], "password": created["password"]},
        )
        assert response.status_code == 200, response.text
        token = response.json()["access_token"]
        return {
            **created,
            "headers": {"Authorization": f"Bearer {token}"},
        }

    return _auth
