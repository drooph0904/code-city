CATEGORY_COLOR = {
    "ai": "#B388FF", "infra": "#4D8DF0", "api": "#F2A93B",
    "frontend": "#35D0E8", "data": "#3FD08A", "core": "#8B93AD",
}

_AI_LIBS = {"openai", "anthropic", "langchain", "llama_index", "transformers",
            "sentence_transformers", "cohere", "chromadb", "qdrant_client", "pinecone", "faiss"}
_API_LIBS = {"fastapi", "flask", "starlette", "django", "aiohttp", "sanic"}
_DATA_LIBS = {"sqlalchemy", "psycopg2", "psycopg", "pymongo", "redis", "asyncpg", "sqlite3", "pandas", "numpy"}

_AI_WORDS = ("rag", "embed", "llm", "retriev", "rerank", "vector", "prompt", "agent")
_API_WORDS = ("api", "router", "route", "endpoint", "handler", "controller")
_FRONTEND_WORDS = ("frontend", "/ui", "ui/", "component", "view", "template", "render", ".tsx", ".jsx")
_DATA_WORDS = ("db", "model", "schema", "repository", "migration", "store", "dao", "orm")
_INFRA_WORDS = ("docker", "terraform", "k8s", "kube", "deploy", "cicd", "workflow", "infra", "config", "settings", "cli")


def _has(words, hay):
    return any(w in hay for w in words)


def category(path: str, package: str, libs: set) -> str:
    hay = f"{path} {package}".lower()
    libs = {l.lower() for l in libs}
    if libs & _AI_LIBS or _has(_AI_WORDS, hay):
        return "ai"
    if libs & _API_LIBS or _has(_API_WORDS, hay):
        return "api"
    if _has(_FRONTEND_WORDS, hay):
        return "frontend"
    if libs & _DATA_LIBS or _has(_DATA_WORDS, hay):
        return "data"
    if _has(_INFRA_WORDS, hay):
        return "infra"
    return "core"


def health_score(complexity: int, churn: int, dead: bool) -> int:
    score = 100 - min(60, int(complexity * 1.5)) - min(25, churn * 2)
    if dead:
        score -= 15
    return max(0, min(100, score))


def normalize(value: float, max_value: float) -> float:
    return (value / max_value) if max_value else 0.0
