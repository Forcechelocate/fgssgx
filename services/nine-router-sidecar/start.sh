# 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
docker stop 9router
docker rm 9router
docker build -t 9router .
docker run -d --name 9router -p 20128:20128 --env-file .env -v 9router-data:/app/data 9router