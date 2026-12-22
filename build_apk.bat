@echo off
chcp 65001 >nul
echo ============================================
echo   ساخت APK مدیریت مودم D-Link DWR-930M
echo ============================================
if exist gradlew.bat (
    call gradlew.bat assembleDebug
) else (
    gradle assembleDebug
)
if %errorlevel% neq 0 (
    echo [خطا] ساخت APK ناموفق بود. مطمئن شوید Android SDK و JDK 17 نصب است.
    pause
    exit /b 1
)
copy /Y app\build\outputs\apk\debug\app-debug.apk DLink_DWR930M_Manager.apk >nul
echo [موفق] فایل DLink_DWR930M_Manager.apk با موفقیت ساخته شد!
pause
