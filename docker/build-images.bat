@echo off
REM Builds all ClashCode language runner images (context = docker\ folder)
cd /d %~dp0
for %%L in (java python cpp javascript) do (
  echo Building clashcode/%%L:runner ...
  docker build -t clashcode/%%L:runner -f %%L/Dockerfile . || exit /b 1
)
echo All ClashCode runner images built successfully!
