FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

RUN useradd --create-home appuser
USER appuser

EXPOSE 8000
# "::" lauscht auf IPv4 und IPv6, damit Railways privates Netz (IPv6) den Dienst erreicht.
CMD ["sh", "-c", "uvicorn app.main:app --host :: --port ${PORT}"]
