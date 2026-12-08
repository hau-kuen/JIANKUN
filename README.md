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
├── config/
│   └── cast/
│       ├── host.example.json       # AI 主播人设配置模板
│       └── guest.example.json      # AI 嘉宾人设配置模板
└── src/
    ├── types/
    │   └── timeline.ts             # 统一时间轴 JSON 协议类型定义
    ├── director/
    │   ├── tacticalMapper.ts       # 20 区语义坐标映射与防重叠算法
    │   └── cameraController.ts     # 5 大语义机位 2D->3D 姿态计算
    ├── pipeline/
    │   ├── hydrator.ts             # TTS 字级时间戳水合器
    │   └── index.ts                # 流水线最小闭环演示入口
    └── editor/
        └── brollResolver.ts        # AI 剪辑素材检索与切片接口骨架
```

## 快速开始

```bash
npm install
npm run typecheck
npm run dev
```

## 当前阶段

- [x] 初始 TypeScript 工程底座与统一时间轴协议
- [x] 20 区语义坐标映射器（主客队镜像 + 防重叠）
- [x] 5 大语义机位 3D 摄像机姿态计算器
- [x] TTS 字级时间戳两阶段水合器
- [ ] 总编导 Agent（LLM 生成结构化分镜 JSON）
- [ ] TTS 接入与字级时间戳提取
- [ ] 3D 战术导播台录制输出管线
- [ ] B-roll 检索、抽帧筛选与 Remotion/FFmpeg 渲染合成
