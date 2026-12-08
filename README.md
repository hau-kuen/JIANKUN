# JIANKUN — AI Football Tactics Show Pipeline

Multi-Agent 驱动的自动化足球战术节目制作程序，涵盖**总编导分镜、AI 主播/嘉宾对话与 TTS 定标、20 区语义战术导播台、多视角 3D 机位调度、AI 素材检索剪辑与后期合成**。

## 核心架构

1. **统一时间轴协议（Audio-First + 两阶段水合）**：先由编导生成词锚点，待 TTS 输出字级时间戳后由 `hydrator.ts` 精确回填全局绝对毫秒。
2. **20 区语义坐标系（五通道 × 四纵深）**：大模型仅输出语义区与地标，由 `tacticalMapper.ts` 完成主客队 180° 镜像与物理纵横比感知的防重叠排布。
3. **多视角 3D 机位调度**：逻辑层恒为 2D（0–100），由 `cameraController.ts` 映射为 5 大转播机位（含 180° 越轴保护）。
4. **AI 剪辑与 B-roll 解析**：由 `brollResolver.ts` 统一承接素材检索、防版权/水印过滤与 Ken Burns 动态运镜参数。

## 目录结构

```text
JIANKUN/
├── README.md
├── package.json
├── tsconfig.json
├── vite.config.ts
├── config/
│   └── cast/
│       ├── host.example.json       # AI 主播人设配置模板
│       └── guest.example.json      # AI 嘉宾人设配置模板
├── src/
│   ├── types/
│   │   └── timeline.ts             # 统一时间轴 JSON 协议类型定义
│   ├── director/
│   │   ├── tacticalMapper.ts       # 20 区语义坐标映射与防重叠算法
│   │   └── cameraController.ts     # 5 大语义机位 2D->3D 姿态计算
│   ├── pipeline/
│   │   ├── hydrator.ts             # TTS 字级时间戳水合器
│   │   └── index.ts                # 流水线最小闭环演示入口
│   ├── editor/
│   │   └── brollResolver.ts        # AI 剪辑素材检索与切片接口骨架
│   └── studio3d/                   # 可复用 3D 战术运镜演播台插件（零 UI 耦合）
│       ├── TacticalStudio3D.ts     # 插件主入口类（mount / dispatch / playTimeline / export）
│       ├── pitchBuilder.ts         # 105×68m 3D 球场、20/18 区草坪与「亦嘉光诚」水印
│       ├── playerManager.ts        # 哑光立体 3D 球衣、无框文字与电影级明暗聚焦
│       ├── cameraRig.ts            # 8 组广播机位、6 组演播室预设运镜、A→B 与微漂移
│       ├── annotationLayer.ts      # 四大分组贴地战术标注 + 越位线/阵型紧凑凸包
│       ├── timelineAdapter.ts      # MasterTimeline / TacticsCue 驱动桥接器
│       └── exporter.ts             # 高清 PNG 截图 & WebM（含字幕/音轨）录屏导出
└── studio-app/                     # 独立深色现代风演播台 GUI（可直接部署 GitHub Pages）
    ├── index.html
    ├── main.ts
    ├── presets.ts                  # 4 套内置球队/阵型预设 + 时间轴试播示例
    └── styles.css
```

## 快速开始

```bash
npm install
npm run typecheck                                # 全工程 TypeScript 类型检查
npm run dev                                      # 跑通 编导草案 -> 配音定标水合 -> 坐标/机位 全闭环
npm run script:gen -- "什么是高位逼抢和越位陷阱" --mock  # 生成 jiankun+zhuning 父子剧本草案（去掉 --mock 则调用 .env 中大模型 API）
npm run studio                                   # 启动 3D 战术运镜演播台（本地 GUI，默认 http://localhost:5173）
npm run studio:build                             # 打包独立演播台静态包到 dist-studio/
```

## 插件复用方式

```ts
import { TacticalStudio3D } from './src/studio3d/index.js';

const studio = new TacticalStudio3D({
  initialTheme: 'deep_blue',
  initialZoneSystem: '20-zone',
  watermarkText: '亦嘉光诚',
});
studio.mount(document.getElementById('stage')!);
await studio.playTimeline(masterTimeline);
```

## 当前阶段

- [x] 初始 TypeScript 工程底座与统一时间轴协议
- [x] 20 区语义坐标映射器（主客队镜像 + 防重叠）与 6 大标准阵型引擎（`formations.ts`）
- [x] 5 大语义机位 3D 摄像机姿态计算器
- [x] TTS 字级时间戳两阶段水合器
- [x] 可复用 3D 战术运镜演播台插件（`src/studio3d/`）与独立深色 GUI（`studio-app/`）
- [x] 总编导 Agent（`showrunner.ts`）、阿琨/小宁子人设与 4 秒固定片头
- [x] Gemini 原生 TTS 缓存配音管线（`src/voice/`）与演播台一键出片本地 API（`/api/produce`）
- [ ] FFmpeg 9:16/16:9 自动化成片封装（含 BGM 闪避与片尾落版）
- [ ] AI 剪辑 B-roll 检索与画中画合成
