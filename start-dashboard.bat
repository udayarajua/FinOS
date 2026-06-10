@echo off
title Personal Finance Dashboard

cd /d D:\finance-dashboard

start http://127.0.0.1:8000

python -m http.server 8000

pause