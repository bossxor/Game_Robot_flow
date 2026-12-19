# Robo Relay

색 맞는 로봇을 보내 보드 블록을 회수하고 트럭에 싣는 **Android 네이티브 3D 퍼즐**입니다.

설치: [Robo Relay v0.1.1](https://github.com/bossxor/Game_Robot_flow/releases/tag/v0.1.1)에서 APK 다운로드

v0.1.1: Colony Flow식 홈/게임 크롬(둥근 볼드 폰트·핑크 일시정지·금색 배속·흰 슬롯·라벤더 아이템 트레이), 로봇·트럭 유지.

- 앱 이름: **Robo Relay**
- 패키지 ID: `com.bossxor.roborelay` (Colony Flow·이전 robotflow 앱과 별개)
- 서명: 전용 `robo-relay` 키스토어

Android 8.0(API 26)+ / OpenGL ES 2.0. 오프라인 500레벨.

## 플레이

- 대기열 앞쪽 컨테이너를 골라 작업 칸(기본 5)에 올린다
- 같은 색 로봇이 블록을 집어 공용 트럭에 싣는다
- 슬롯이 막히면 패배, 보드를 비우면 클리어
- 부스터: 슬롯 추가 · 컬러 제거 · 셔플 · 꺼내기
- 배속 1 / 3 / 5(기억), 남은 컨테이너가 적을 때 자동 마무리 10배
- HARD(5배수) · SUPER HARD(10배수), 일일 보상, 코인 상점
- 설정 제목 7회 터치 → 아이템 무제한 On/Off

## 기술

- 네이티브 Activity + OpenGL ES 3D 메시·조명·깊이
- 로봇: 본체=컨테이너 색, 손·얼굴 흰색, 어두운 외곽선
- 컨테이너 선택 시 로켓 상승, 안착 시 짧은 먼지
- APK에 WebView/HTML/JS 없음. 레벨 JSON만 포함
- 완료한 스테이지, 해금 상태, 코인·부스터, 설정은 이 앱의 `SharedPreferences`에 저장합니다.
- 진행 중인 판은 앱 프로세스가 종료되면 이어지지 않습니다. 클라우드 저장·자동 백업도 지원하지 않습니다.

## 설치

[v0.1.1 릴리스](https://github.com/bossxor/Game_Robot_flow/releases/tag/v0.1.1)에서 `.apk` 파일을 내려받아 Android의 파일 앱에서 열거나, 이미 연결한 테스트 기기에서 아래 명령을 실행합니다. 경로는 실제 다운로드한 APK 경로로 바꿉니다.

```powershell
adb install --user 0 -r "C:\Downloads\RoboRelay-v0.1.1-native-3d-debug.apk"
adb shell am start -n com.bossxor.roborelay/com.bossxor.robotflow.MainActivity
```

이전 앱은 새 앱과 패키지가 달라 제거하지 않아도 됩니다. 이전 앱을 제거하면 기기에 저장된 게임 진행이 사라질 수 있습니다. 설치가 실패해도 기존 앱을 지우기 전에 패키지와 APK 출처를 확인하세요.

예전 `v0.11.0`은 패키지 `com.bossxor.robotflow`용입니다. 현재 Robo Relay는 `v0.1.1`부터 `com.bossxor.roborelay`로 별도 설치되며 두 앱의 진행은 자동으로 합쳐지지 않습니다.

### 업데이트 전 확인

기존 Robo Relay를 업데이트하려면 패키지 ID가 같고 Android에서 기존 설치와 호환되는 서명이어야 합니다. 업데이트가 거부되면 기존 앱을 삭제하거나 데이터를 지우지 말고, 동일한 배포 경로에서 업데이트 APK를 확인하세요. 다운로드한 릴리스 APK와 GitHub Actions의 디버그 산출물을 서로 교체해서 업데이트할 수 있다고 가정하지 마세요.

릴리스 페이지의 APK와 CI의 디버그 APK는 테스트용입니다. CI 통과는 Android 빌드·정적 검사 결과이며, 실기기 설치나 기존 진행 보존을 확인한 결과는 아닙니다. 스토어 배포 전에는 관리되는 스토어 서명과 동일 앱 업데이트 검증이 필요합니다.

## 빌드

JDK 17, SDK 36, Gradle 8.13.

```powershell
cd android
.\gradlew.bat assembleDebug
```

산출: `android/app/build/outputs/apk/debug/app-debug.apk`

## 검증

```sh
node --test
node scripts/verify-native.mjs
```

## 구조

```text
android/app/src/main/java/com/bossxor/robotflow/
  MainActivity.java   메뉴·수명주기·오디오
  NativeScene.java    OpenGL 3D
  NativeHud.java      슬롯·대기열·아이템 UI
  NativeGame.java     규칙·로봇 시뮬레이션
  PlayerSave.java     진행 저장
public/construction-levels/   레벨 500개
scripts/                      생성·검증
tests/native/                 네이티브 엔진 테스트
```

웹 미리보기(선택): `node scripts/serve.mjs` → `http://localhost:5173/`

저장소: [bossxor/Game_Robot_flow](https://github.com/bossxor/Game_Robot_flow)
