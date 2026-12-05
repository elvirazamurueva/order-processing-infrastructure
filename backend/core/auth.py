"""
Утилиты для JWT-авторизации.

- Генерация access-токена.
- Проверка и декодирование токена.
- Зависимость FastAPI для получения текущего авторизованного администратора.
"""

from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from core.config import settings
from core.database import get_db
from crud.admin import get_by_username

# Контекст для безопасного хэширования и проверки паролей (bcrypt).
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Схема авторизации: токен передаётся в заголовке Authorization: Bearer <token>.
security = HTTPBearer()


def hash_password(password: str) -> str:
    """Возвращает bcrypt-хэш пароля."""
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Проверяет открытый пароль против хэша. Возвращает True при совпадении."""
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(subject: str) -> str:
    """
    Создаёт JWT-токен с переданным subject (логин администратора).

    Токен содержит claim exp (время истечения) и sub (логин).
    Подписывается алгоритмом из настроек.
    """
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    payload = {
        "sub": subject,
        "exp": expire,
    }
    return jwt.encode(
        payload,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def get_current_admin(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> dict:
    """
    Зависимость FastAPI: извлекает и проверяет JWT из заголовка Authorization.

    Возвращает dict с полями admin и username при успехе.
    Бросает HTTPException 401 при ошибке.
    """
    token = credentials.credentials
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Недействительный или истёкший токен.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        username: str | None = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    admin = get_by_username(db, username)
    if admin is None:
        raise credentials_exception

    return {"admin": admin, "username": username}
