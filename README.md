# Bangumi 超合金快捷搜索 🔍

当前版本：**1.1.0**

在 Bangumi 站内选中文本后，鼠标旁会出现快捷搜索浮窗，点击即可搜索动画、书籍、游戏等条目。待审核通过后，可以在 [Bangumi 超合金组件](https://bgm.tv/dev/app/6658) 中订阅，也可以直接安装到 Tampermonkey / Violentmonkey。

> 🧪 本项目为纯 Vibe Coding 产物，零人类手工编码，但会持续维护和改进。

## 💡 制作缘由

制作这个组件的想法是来源于在一些条目的评论中看到不认识的角色名或作品名，复制粘贴搜索了几次后，觉得要是可以一键搜索就好了，于是就有了这个组件。但做好后又觉得可能没几个人有这个需求，希望能过审核。

## ✨ 功能

| 功能 | 说明 |
|---|---|
| **划词搜索** | 选中文本后显示搜索浮窗，点击即可前往 Bangumi 条目搜索 |
| **三种浮窗模式** | 可选择完整浮窗、仅保留图标的精简浮窗，或彻底关闭浮窗 |
| **两种跳转方式** | 默认在新标签页打开，也可改为覆盖当前页面并使用返回键返回 |
| **自定义快捷键** | 默认不占用任何快捷键；可录制自己的组合键，也可以随时清除 |
| **完全静默模式** | 同时关闭浮窗和快捷键时允许组件不触发搜索，并在设置页显示提示 |
| **账号云同步** | 超合金组件可将设置同步到 Bangumi 账号，并保留本地副本 |
| **智能定位** | 浮窗跟随鼠标，靠近页面边缘时自动调整位置 |
| **多域名支持** | 支持 `bgm.tv`、`bangumi.tv`、`chii.in` 和 `bangumi.lol` 及其子域名 |

## 🎨 预览

选中文本后，浮窗会出现在鼠标附近：

![划词搜索浮窗](docs/images/popup-preview.png)

<details>
<summary><strong>展开查看个性化面板</strong></summary>

<br>

<table>
  <tr>
    <th>油猴脚本：本地设置</th>
    <th>超合金组件：账号云同步</th>
  </tr>
  <tr>
    <td><img src="docs/images/settings-local.png" alt="油猴脚本的本地设置面板"></td>
    <td><img src="docs/images/settings-cloud.png" alt="超合金组件的云同步设置面板"></td>
  </tr>
</table>

浮窗和快捷键均关闭时，会提醒用户组件当前处于完全静默状态：

<p align="center">
  <img src="docs/images/settings-inactive-warning.png" alt="完全静默模式提示" width="560">
</p>

</details>

## 📦 安装

### Bangumi 超合金组件

待审核通过后，可在 [Bangumi 超合金组件](https://bgm.tv/dev/app/6658) 中直接订阅。超合金组件版本支持账号云同步。

### Tampermonkey / Violentmonkey

安装仓库中的 [`bangumi-quick-search.user.js`](bangumi-quick-search.user.js)，或者使用以下地址：

<https://raw.githubusercontent.com/aauu315/bangumi-quick-search/master/bangumi-quick-search.user.js>

油猴脚本能够使用全部搜索和个性化功能，但设置只保存在当前浏览器、当前域名中，不支持 Bangumi 账号云同步。

## 🎮 使用方式

### 划词浮窗

1. 在支持的 Bangumi 域名中选中文字。
2. 点击鼠标旁出现的粉红色浮窗。
3. 脚本使用当前站点域名打开条目搜索结果。

### 自定义快捷键

1. 打开 Bangumi 的“个性化”面板。
2. 切换到“快捷搜索”标签页。
3. 点击“录制快捷键”，然后按下想使用的组合键。

快捷键默认未设置，并且至少需要包含 `Ctrl`、`Alt` 或 `Meta`（Windows / Command）之一。

## ⚙️ 个性化设置

设置页目前包括：

- 浮窗样式：完整、精简或关闭。
- 搜索结果：新标签页或当前页面。
- 键盘快捷键：录制或清除自定义组合键。

超合金组件优先读取账号云端设置，并在当前浏览器保存本地副本。第一次启用云同步且云端没有数据时，会将当前域名已有的本地设置迁移到云端。

> 停用超合金组件后，Bangumi 可能删除该组件的云端设置；油猴脚本中的本地设置不受影响。

## 🔎 搜索范围

当前仅搜索 Bangumi 条目，搜索路径为：

```text
https://当前域名/subject_search/关键词
```

脚本会跟随当前域名，因此在镜像域名中使用时不会强制跳回其他站点。

## 📄 主要文件

```text
bgm-search/
├── bangumi-quick-search.user.js
├── README.md
├── LICENSE
└── docs/
    └── images/
        ├── popup-preview.png
        ├── settings-cloud.png
        ├── settings-inactive-warning.png
        └── settings-local.png
```

## 🔧 技术说明

- 原生 JavaScript，无第三方依赖。
- 使用 `@grant none` 在页面环境中运行。
- 使用 `window.open` 或当前页面跳转打开搜索结果。
- 超合金组件通过 `chiiApp.cloud_settings` 保存账号云端设置。
- 云接口不可用时自动使用浏览器 `localStorage`。

## 📝 License

本项目采用 [MIT License](LICENSE)。
