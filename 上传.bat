@echo off
pscp -r dist/assets dist/index.html xia@20.89.53.251:/www/wwwroot/yuyue-admin
echo 上传完成，请去服务器移动文件
pause
