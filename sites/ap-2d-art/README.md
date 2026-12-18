# Azur Promilia — 2D 美术档案

静态、无构建步骤的 2D 美术展示站。原生 JavaScript，支持图片、Spine Q版、移动端页面模板与整页全屏。

> 素材版权归原作者 / 官方所有 · 本页仅整理展示，不作商用

## 仓库边界

本目录包含站点壳、适配器、样式、数据清单与第三方库。

`media/`（官方图像、Spine 资源与派生图）不随仓库分发。完整站点由维护者另行部署；本仓库不提供素材下载链接，也不包含资源提取工具。

缺少 `media/` 时，页面脚本与数据结构仍可阅读，但图片和 Q 版资源无法渲染。这是保持公开仓库最小化的有意边界，不是运行缺陷。

## 功能

- 三个内容区：20 张过场图、216 张定弦图（24 角色）、Q版 01–06 六套。
- 首页轮播、分类角色索引、详情查看器、图片上一张 / 下一张与焦点恢复。
- Q版 Spine 运行时、Raw slot 图层开关、播放 / 暂停、重置视角与 PNG / 视频 / ZIP / GIF 导出。
- 图片灯箱：适配、缩放、拖动、双指、键盘与焦点返回。
- 黑白主题、整页全屏、滚动恢复与移动端三段 sheet。
- 手机竖屏、手机横屏与桌面三套页面模板；版权句位于首页/分类页脚与详情舞台底角。
- 独立更新日志：页头“更新日志”按钮，数据由 `changelog.json` 提供。

## 运行

完整运行需要 Node.js 与外部 `media/` 目录。将 `media/` 放回本目录后：

    node serve.js

打开 http://127.0.0.1:8792/ 。端口被占用时可在启动前设置环境变量 `PORT`。
需要 HTTP；直接双击 `index.html` 时浏览器不能读取 JSON 清单。

## 结构

    index.html                 页面入口
    serve.js                   本地静态服务器
    assets/app.js              路由、页面壳与状态
    assets/adapters/           image / spine 查看器
    assets/site*.css           基础与各版本样式
    assets/vendor/             第三方运行库与许可证
    data/catalog.json          分类与首页入口
    data/manifests/            分类清单与来源校验
    changelog.json             更新日志数据

## 第三方

运行库与许可证见 [assets/vendor/THIRD_PARTY_NOTICES.md](assets/vendor/THIRD_PARTY_NOTICES.md)。

## 许可

代码采用 MIT 许可，见仓库根 [LICENSE](../../LICENSE)。

游戏名称、角色、图像与游戏原始素材不属于本项目代码许可，且不随本仓库分发。
