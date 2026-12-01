@echo off
title StudyFlow — Smart Student Study Management Platform
cd /d "%~dp0"
echo Starting StudyFlow server...
start "" "http://127.0.0.1:3000"
node server/index.js
pause
