# Game Mod Lab

游戏相关的网页与工具工程：静态展示站、动效集成、版式工程、配套脚本。

仓库只含**我们自己写的代码与索引数据**，不分发游戏原始素材。

## 项目

| 目录 | 项目 | 说明 | 状态 |
|---|---|---|---|
| [`sites/lingzi-card/`](sites/lingzi-card/) | 灵子卡查看器 | 79 张卡的在线浏览页，含 Spine / Cubism 动效与三态版式 | 在线 |
| [`sites/ap-2d-art/`](sites/ap-2d-art/) | 2D 美术档案 | 20 过场 / 216 定弦 / 6 Q版 / 79 灵子卡；图片、Spine、视频查看，手机页面模板 | 在线 |
| [`sites/silver-palace/`](sites/silver-palace/) | Silver Palace 本性查看器 | 21 位角色、126 个本性节点的静态浏览页 | 在线 |

在线：https://lingzi-card.pages.dev · https://ap-2d-art.pages.dev · https://silver-palace-persona.pages.dev

## sites/lingzi-card

单页静态站，原生 JavaScript，无框架、无构建步骤。

### 功能

- 79 张卡面，按 2 / 3 / 4 档筛选，支持名字与编号搜索
- 更新日志入口与独立数据：`changelog.json`
- 动效直出：Spine（.skel + atlas）与 Cubism 4（model3 + moc3）同页共存，切卡时释放画布
- 三态版式：桌面 / 手机竖屏 / 手机横屏，由单一状态源驱动，不用 `@media` 切换版式
- 手机端：`100dvh` + `env(safe-area-inset-*)`，按浏览器能力分三档降级
- 缩略条可收起展开，桌面端 `R` 键切换

### 结构

    卡页.html          页面本体（骨架 + 样式 + 一个 module script）
    _mod/list.js       列表与缩略条
    _mod/state.js      筛选与搜索状态
    _mod/cardshell.js  卡片外壳与取景
    _mod/spine.js      Spine 加载、播放、释放
    _mod/cubism.js     Cubism 加载、播放、释放
    _mod/ui.js         底色主题、收起、粒子层
    _mod/hud.js        顶栏与提示
    _mod/boot.js       启动与调度
    _mod/log.js        更新日志弹层
    cards.json         79 张卡的索引数据（编号 / 名字 / 档位 / 资源路径）
    changelog.json     更新日志数据

### 实现要点

- **版式单一状态源**：JS 算一次 `mode()`，写到 `body` 的 class 上，CSS 按 class 命中；不在媒体查询里做布局切换。
- **缩放不抢所有权**：布局缩放走 CSS 变量 `--k`，不覆盖第三方库写在元素上的 `transform`。
- **动效生命周期**：切卡时递增 token 使旧加载失效，释放画布与纹理，控制移动端内存。
- **验收脚本化**：33 项交互断言（用 `elementFromPoint` 判按钮是否真能点）+ 32 张卡取景回归 + 42 个模型缩略图 + 56 项覆盖场景（脚本本地维护，不随公开仓发布）。

### 技术栈

| 组件 | 用途 | 许可 |
|---|---|---|
| Spine Runtimes | 骨骼动画播放（直接使用 spine-core 的 SceneRenderer） | Spine Runtimes License |
| PixiJS | WebGL 渲染底座 | MIT |
| pixi-live2d-display | Cubism 4 模型适配 | MIT |
| Live2D Cubism Core | Live2D 运行时 | Live2D Proprietary Software License |

Cubism 相关三个库合计 783 KB，按需加载：仅当首次遇到 Cubism 卡时才拉取，首屏不为它付费。

## sites/ap-2d-art

静态、无构建的 2D 美术展示站；详见 [站点 README](sites/ap-2d-art/README.md)。

- 20 张过场图、216 张定弦图（24 角色）、Q版 01–06、79 张灵子卡（42 视频 / 37 图片）
- 图片查看器与图片灯箱，Q版 Spine 运行时与导出
- 灵子卡视频 / 图片二级视图、分类内搜索、视频播放与网页内全屏
- 黑白主题、整页全屏、手机竖屏 / 横屏页面模板
- 公开仓库不含 `media/`；素材边界与运行说明见站点 README

在线：https://ap-2d-art.pages.dev

## 声明

页内美术资源版权归原作者 / 官方所有，本站仅作整理展示，不作商用。

本仓库不包含游戏原始资源文件，也不提供用于获取这些资源的工具。

## License

MIT
