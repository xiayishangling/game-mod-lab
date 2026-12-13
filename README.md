# Game Mod Lab

游戏相关的网页与工具工程：静态展示站、动效集成、版式工程、配套脚本。

仓库只含**我们自己写的代码与索引数据**，不分发游戏原始素材。

## 项目

| 目录 | 项目 | 说明 | 状态 |
|---|---|---|---|
| [`sites/lingzi-card/`](sites/lingzi-card/) | 灵子卡查看器 | 76 张卡的在线浏览页，含 Spine / Cubism 动效与三态版式 | 在线 |

在线：https://lingzi-card.pages.dev

## sites/lingzi-card

单页静态站，原生 JavaScript，无框架、无构建步骤。

### 功能

- 76 张卡面，按 2 / 3 / 4 档筛选，支持名字与编号搜索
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
    cards.json         76 张卡的索引数据（编号 / 名字 / 档位 / 资源路径）

### 实现要点

- **版式单一状态源**：JS 算一次 `mode()`，写到 `body` 的 class 上，CSS 按 class 命中；不在媒体查询里做布局切换。
- **缩放不抢所有权**：布局缩放走 CSS 变量 `--k`，不覆盖第三方库写在元素上的 `transform`。
- **动效生命周期**：切卡时递增 token 使旧加载失效，释放画布与纹理，控制移动端内存。
- **验收脚本化**：33 项交互断言（用 `elementFromPoint` 判按钮是否真能点）+ 76 张卡取景像素回归（MAE ≤ 1.8，差异像素 ≤ 0.11%）。

### 技术栈

| 组件 | 用途 | 许可 |
|---|---|---|
| Spine Runtimes | 骨骼动画播放（直接使用 spine-core 的 SceneRenderer） | Spine Runtimes License |
| PixiJS | WebGL 渲染底座 | MIT |
| pixi-live2d-display | Cubism 4 模型适配 | MIT |
| Live2D Cubism Core | Live2D 运行时 | Live2D Proprietary Software License |

Cubism 相关三个库合计 783 KB，按需加载：仅当首次遇到 Cubism 卡时才拉取，首屏不为它付费。

前端做法与经验来自本机 `_Frontend` 经验库（由 BD2 gallery.html 的实测与审查沉淀）。

## 声明

页内美术资源版权归原作者 / 官方所有，本站仅作整理展示，不作商用。

本仓库不包含游戏原始资源文件，也不提供用于获取这些资源的工具。

## License

MIT
