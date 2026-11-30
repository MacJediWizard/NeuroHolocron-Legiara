FROM python:3.12-slim
RUN pip install --no-cache-dir aiosmtpd==1.4.6
COPY bridge.py /app/bridge.py
USER nobody
EXPOSE 2525
CMD ["python", "-I", "/app/bridge.py"]
