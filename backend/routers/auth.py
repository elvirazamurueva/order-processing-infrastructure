"""
API-маршруты авторизации (auth).

Маршрутизатор подключается в main.py по префиксу /api/auth.
Эндпоинты регистрации, входа и проверки токена.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from core.auth import create_access_token, get_current_admin, hash_password, verify_password
from core.database import get_db
from crud.admin import (
    create as create_admin,
    count as count_admins,
    get_by_username,
)
from schemas.admin import (
    AdminCreate,
    AdminLogin,
    AdminResponse,
    Token,
)

router = APIRouter(prefix="/auth", tags=["Авторизация"])


@router.post(
    "/register",
    response_model=AdminResponse,
    status_code=201,
    summary="Зарегистрировать первого администратора",
)
def register_first_admin(
    data: AdminCreate,
    db: Session = Depends(get_db),
) -> AdminResponse:
    """
    Создаёт первого администратора.

    Запрос разрешён ТОЛЬКО если в базе ещё нет ни одного администратора.
    После создания первого администратора публичная регистрация закрывается.
    Защита от одновременных запросов обеспечивается блокировкой на уровне БД.
    """
    admin = create_admin(db, username=data.username, hashed_password=hash_password(data.password))
    if admin is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Регистрация закрыта: первый администратор уже существует.",
        )
    return admin


@router.post(
    "/login",
    response_model=Token,
    summary="Войти в админ-панель",
)
def login(data: AdminLogin, db: Session = Depends(get_db)) -> Token:
    """
    Проверяет логин и пароль, возвращает JWT-токен доступа.

    При невалидных учётных данных возвращается 401.
    """
    admin = get_by_username(db, data.username)
    if admin is None or not verify_password(data.password, admin.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный логин или пароль.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = create_access_token(subject=admin.username)
    return Token(access_token=access_token)


@router.get(
    "/check",
    response_model=dict,
    summary="Проверить наличие администраторов",
)
def check_admins(db: Session = Depends(get_db)) -> dict:
    """
    Возвращает статус наличия администраторов в базе.

    Пример ответа: {"admins_exist": true/false}
    Используется фронтендом для определения режима (вход vs регистрация).
    """
    return {"admins_exist": count_admins(db) > 0}


@router.get(
    "/me",
    response_model=AdminResponse,
    summary="Данные текущего администратора",
)
def get_me(current: dict = Depends(get_current_admin)) -> AdminResponse:
    """
    Возвращает данные авторизованного администратора.
    Требует валидный JWT в заголовке Authorization.
    """
    return AdminResponse.model_validate(current["admin"])
