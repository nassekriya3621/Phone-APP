# 早睡健康值 (Sleep Health App)

导入手机睡眠截图，离线 OCR 自动识别入睡时间，游戏化累计健康值：

- **22:00 及之前入睡**：`+120` 绿色金币健康值（封顶）
- **22:00 ~ 00:00**：每晚 10 分钟少 10 分（如 `22:30` -> `+90`，`23:00` -> `+60`，`00:00` -> `0`）
- **00:00 之后入睡**：每过 10 分钟 `-10` 红色血量（如 `00:10` -> `-10`，`00:30` -> `-30`，`01:00` -> `-60`）
- **合并结算**：所有加减累计到总健康值（可为负），每天限一条记录（重复导入同日期会提示覆盖）。

## 本地运行预览

```bash
cd sleep-health-app
npm install
npm run dev
```

## 生成安卓 APK

本机如果装了 **Android Studio**（含 JDK 21 与 Android SDK）：

```bash
cd sleep-health-app
npm run cap:sync
cd android
./gradlew assembleDebug
```

生成的安装包在 `android/app/build/outputs/apk/debug/app-debug.apk`，发到安卓手机即可直接安装。

也可以把仓库推到 GitHub，`.github/workflows/build-apk.yml` 会自动在云端编译并输出可下载的 `app-debug.apk`。
