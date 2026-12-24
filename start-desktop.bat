@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 7702 Studio 桌面端...
npm run desktop:dev
pause
