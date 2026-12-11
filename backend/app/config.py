from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    retriever_mode: Literal["fake", "dense", "hybrid", "bm25"] = "fake"
    llm_mode: Literal["stub", "openai"] = "stub"
    database_url: str | None = None
    openai_api_key: SecretStr | None = None
    umls_api_key: SecretStr | None = None
    umls_enabled: bool = True
    # Comma-separated. A str because pydantic-settings reads lists as JSON
    cors_origins: str = "http://localhost:5173"
    rerank_mode: Literal["off", "crossencoder"] = "off"
    rerank_candidates: int = Field(default=20, ge=1)  # passages scored
    rerank_top_k: int = Field(default=5, ge=1)  # passages returned
    retriever_candidates: int = Field(default=30, ge=1)  # per retriever
    dense_distance: Literal["cosine", "euclidean", "inner_product"] = "cosine"
    verifier_mode: Literal["off", "nli"] = "off"
    supabase_url: str | None = None
    supabase_anon_key: str | None = None

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @model_validator(mode="after")
    def _top_k_fits_candidates(self) -> "Settings":
        if self.rerank_top_k > self.rerank_candidates:
            raise ValueError(
                "RERANK_TOP_K cannot be larger than RERANK_CANDIDATES"
            )
        return self
