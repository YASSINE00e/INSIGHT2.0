from base64 import b64decode
from pathlib import Path
from typing import Literal

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=Path(__file__).resolve().parents[1] / '.env', extra='ignore')

    firebase_project_id: str = 'demo-insight'
    firebase_storage_bucket: str = 'demo-insight.appspot.com'
    firebase_auth_emulator_host: str | None = None
    firestore_emulator_host: str | None = None
    firebase_storage_emulator_host: str | None = None
    google_application_credentials: Path | None = None
    web_origin: str = 'http://localhost:5173'
    mobile_web_origin: str = 'http://localhost:8081'
    llm_provider: Literal['disabled', 'openai_compatible'] = 'disabled'
    llm_base_url: str = ''
    llm_model: str = ''
    llm_api_key: SecretStr = SecretStr('')
    ocr_languages: str = 'fra+eng'
    link_key_wrapping_key: SecretStr = SecretStr('')
    expo_push_enabled: bool = False
    expo_push_access_token: SecretStr = SecretStr('')

    @property
    def emulator(self) -> bool:
        return self.firebase_project_id.startswith('demo-')

    @model_validator(mode='after')
    def validate_services(self):
        hosts = (self.firebase_auth_emulator_host, self.firestore_emulator_host, self.firebase_storage_emulator_host)
        if (self.emulator and not all(hosts)) or (not self.emulator and any(hosts)):
            raise ValueError('Set all three Firebase emulator hosts for demo-* projects only')
        if self.llm_provider != 'disabled' and not (
            self.llm_base_url.startswith('https://') and self.llm_model and self.llm_api_key.get_secret_value()
        ):
            raise ValueError('Remote LLM requires an HTTPS base URL, model and API key')
        if key := self.link_key_wrapping_key.get_secret_value():
            try:
                if len(b64decode(key, validate=True)) != 32:
                    raise ValueError
            except ValueError:
                raise ValueError('LINK_KEY_WRAPPING_KEY must be a base64-encoded 32-byte key') from None
        return self
