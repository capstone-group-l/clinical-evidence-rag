from app.config import Settings
from app.fakes import AlwaysPassVerifier
from app.interfaces import Verifier


def build_verifier(settings: Settings) -> Verifier:
    if settings.verifier_mode == "nli":
        from app.verifiers.nli import NLIVerifier

        return NLIVerifier()
    return AlwaysPassVerifier()
