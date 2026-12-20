# CdsCTF 前端一致性审查

2026-12-20 · `feat/cluster` · 审查基线 `69832ddf`

**优先保证用户能完成任务、能安全退出、能知道哪些内容已保存。** 现有暖灰底色、紧凑布局、Lucide 图标、语义色和组件库可以保留。主要分歧发生在同一个按钮、开关、弹窗或状态在不同页面的行为上。

[弹窗规则](#dialogs) · [保存规则](#drafts) · [实测问题](#reproduced) · [其他不一致](#details) · [迁移清单](#inventory) · [验收与范围](#tests)

## 第一轮更新记录

下文的原始数量、截图和行号均以审查基线为准。第一轮已迁移[清单](#inventory)中的 34 个弹窗入口。实例详情和停止实例现在按任务分别渲染。新增约定见[前端设计指南](../.agents/skills/frontend-design/SKILL.md#dialogs-and-overlays)，实现见[共享弹窗](../web/src/components/ui/dialog.tsx)。

| 场景 | 回归检查 |
| --- | --- |
| 阅读、公告、题目、图表与抽屉 | 确认只有一个可访问标题，关闭按钮有名称。公告详情的返回按钮只回到列表。管理端预览点击和回车均发往调试接口，比赛和练习仍走普通提交。 |
| 创建 | 在 375 × 667 创建用户，顶部和页脚保持可见，字段可滚到权限末项。所有实体创建流程在填写后通过 ×、取消、Esc、遮罩均直接退出，重开恢复默认值。黄点仅提示状态。 |
| 编辑 | 编辑通知、计分配置或基础权限时，改值显示静态黄点和「未保存」，还原值后消失。有改动时退出，继续编辑保留草稿，放弃后重开恢复初始值。 |
| 确认操作 | 首次回车应取消。连续触发只发一次请求，等待期间不可重复提交或退出，模拟 HTTP 400 后恢复「取消」焦点并允许重试。移除赛题时校对消息中的题名和作用范围。 |
| 嵌套操作 | 日历翻月和 Esc 不修改日期，选日或清空才改变字段。通知上传图片期间继续输入，移动或删除占位、并发上传逆序完成均不覆盖新文字。上传占位仍存在时禁止保存通知。 |

以上为本地 Chromium 与模拟接口的检查项。上传开始后关闭编辑器会忽略旧回调，服务端可能已接收文件。其他高影响操作的确认、表格和全局主题仍在后续批次。

## 第二轮更新记录

[清单](#inventory)中的 16 个页面编辑区已使用[保存操作栏](../web/src/components/ui/form-actions.tsx)。3 个编辑弹窗沿用「取消」和关闭确认。创建实体时始终允许直接退出，包括首次保存前的练习场笔记。

### 可选字段

用 [`FormLabel optional` 或 `Label optional`](../web/src/components/ui/label.tsx) 在字段名后显示轻量的本地化标识。权限、端口、环境变量等整组可空的项目在组名后放一次 `OptionalMark`。已添加的行仍按各自规则校验。必填字段不加星号。

判断依据是当前场景下用户能否留空保存。比赛的冻结时间必填，单题的冻结时间可选。通知允许不关联题目。邮件密码留空沿用原值，保留这个说明。已有默认值的开关、筛选和触发模板填充的操作不标「可选」。省略 PATCH 属性表示不更新该项，不能据此推断输入可以清空。

### 图片字段

个人、队伍、身份提供商的头像，比赛海报、图标和平台标志共用 [AvatarField](../web/src/components/widgets/avatar-field.tsx)。点击预览可上传或直接更换。仅有自定义图片时，在标题行右侧显示删除按钮。平台标志的操作名为「恢复默认标志」。

点击删除后先确认，初始焦点在「取消」。失败可在原弹窗重试，成功后焦点回到图片选择按钮。图片操作立即生效，保留其他字段的草稿，放弃表单修改无法撤销图片操作。

### 保存和回归检查

| 场景 | 预期行为 |
| --- | --- |
| 初次载入与手动还原 | 无黄点、无「放弃修改」，保存禁用。改变实际数据后显示一处静态黄点、状态文字和操作按钮。 |
| 保存与重试 | 保存时防止重复提交。失败保留内容，提示避开按钮。提交成功后使用服务端确认值更新基准，未触碰的图片与独立开关保留原状态。 |
| 主动放弃 | 恢复最新数据，清空错误和未确认标签。长文和脚本先确认，放弃之后清空编辑器撤销历史。上传与删除图片立即生效。 |
| 后台刷新 | [草稿钩子](../web/src/hooks/use-form-draft.ts)保护同一对象的编辑。遇到远端变化时显示提示，放弃即可读取最新内容。网络策略仍按版本处理冲突。 |
| 切换与退出 | 登录方式切换保留各自草稿，保存和放弃只影响当前方式。[离开保护](../web/src/components/utils/unsaved-changes.tsx)检查全部待保存区域。站内跳转可继续编辑，刷新和关闭标签页由浏览器提供提示。 |
| 校验与可访问性 | 错误随输入框下方的内容换行。窄屏下检查登录错误与找回入口、验证码重发倒计时、编辑器标签与说明、头像按钮及动态表格增删。 |

Chromium 交互回归使用本地开发前端与拦截的模拟 API，覆盖简体中文、繁体中文、英文、日文和亮暗主题抽样。测试未对本地业务数据执行创建、修改或删除。原始审查材料从下节开始，统计与源码行号仍按审查基线记录。

## 第三轮更新记录

| 场景 | 统一规则和回归检查 |
| --- | --- |
| 题目内容 | [Markdown 渲染器](../web/src/components/ui/markdown-render.tsx)在内容不变时复用原节点。用长行代码向右滚动 351 像素，跨过多次倒计时刷新后应保持原位置。 |
| 解题思路 | 只在比赛题目页提供[提交弹窗](../web/src/pages/games/game_id/_blocks/writeup-dialog.tsx)，旧链接跳转到该页。弹窗标题、后台表头和题目编辑入口共用 `common:writeup`，弹窗中省略队伍名。用户选择文件后提交或替换，失败时保留选择，已有文件可下载。允许单个非空 PDF，最大 50 MiB。替换时先写入新稿，兼容读取旧文件。 |
| 卡片 | 整张可操作的成员卡和题目卡使用 [Card interactive](../web/src/components/ui/card.tsx)，保留链接或原生按钮语义。悬停和键盘聚焦均有反馈。后台统计卡及锁定的题目卡保持静态。 |
| 标题与操作 | [PageTitle](../web/src/components/ui/page-title.tsx)统一浅色圆角图标背景，侧栏使用紧凑尺寸。页面操作区复用 FormActions 或 FormFooter 的单条分隔线。常见的编辑和删除图标保留可访问名称，移除重复提示。个人令牌的创建、过期、最近使用时间配图标，窄屏允许换行。 |
| 登录与注册 | 侧栏使用紧凑版 PageTitle。服务名称、入口地址、脚本、启用和注册开关位于同一个表单。脚本模板下拉框在标签与编辑器之间独占一行。一次保存当前方式的变更，切换方式保留各自草稿。图标仍独立即时更新。旧服务配置链接跳至对应登录方式。 |
| 分数走势 | 积分榜与展开弹窗共用折线图标，分别沿用 PageTitle 和 DialogHeader 的标题样式。 |
| 管理员头像操作 | 持有用户管理权限的管理员可从用户编辑页上传、更换或移除指定用户的头像。图片操作独立于资料草稿，管理端移除时只清除目标记录的图片引用。 |

交互检查覆盖本地 Chromium、模拟 API、四种界面语言及桌面和窄屏布局。服务端单独验证头像权限、上传容量边界和新旧解题思路文件的读取顺序。

<a id="dialogs"></a>
## 1. 弹窗应该怎样关闭

**现状**　34 处弹窗中，30 处没有显式退出按钮。19 个可反复编辑的保存区中，只有 4 个按改动控制保存，1 个提供放弃操作。统计口径与例外见[迁移清单](#inventory)。

建议每个弹窗都提供看得见、键盘可达的退出方式。按任务决定位置。下列是产品建议，参考了 [W3C 对模态框关闭、初始焦点和焦点归还的说明](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)。

| 用户任务 | 右上角 × | 底部 | 打开时的焦点 |
| --- | --- | --- | --- |
| 阅读正文、公告、图表、实例详情、移动抽屉 | 有，名称为「关闭」 | 不加取消 | 短内容可落在关闭按钮，长内容先读标题 |
| 创建、编辑、加入、验证 | 有 | 「取消」＋「创建用户／保存／加入团队／验证邮箱」 | 第一个可编辑字段，长表单先保证开头可见 |
| 删除、撤销、退出团队、确认准备、停止实例 | 无 | 「取消」＋明确动作。影响不可逆时用红色主按钮 | 默认聚焦「取消」，回车不能直接执行危险动作 |
| 编辑已有数据时放弃修改 | 无 | 「继续编辑」＋「放弃修改」 | 默认聚焦「继续编辑」，Esc 也回到编辑 |
| 题目详情、调试预览 | 有 | 保留实例与提交操作，不加通用取消 | 可见标题或合适的首个操作。预览的提交应写「调试提交」 |

- **统一退出路径。** ×、取消、Esc、点遮罩走同一判断。创建任何实体时直接退出。编辑已有数据时，仅在有修改且退出会丢失修改时确认。确认框的 Esc 或遮罩只取消操作。日期选择器等子浮层先处理自己的 Esc。关闭后焦点归还触发器，若该行已删除，则移到下一行或列表标题。
- **提交中。** 短请求期间锁定重复提交和会产生歧义的退出入口，按钮保留动词并显示进度。超时或失败恢复操作并保留输入。长任务单独交代是否后台继续，关闭窗口不能被描述为取消了服务端任务。
- **布局。** 头尾保持可见，单一正文区域 `min-h-0 overflow-y-auto`，容器限制在 `calc(100dvh - 2rem)` 内。极矮屏允许整框滚动。验证错误和长译文可换行。底部次操作在前，主操作在后，窄屏无法并排时允许折行。不要在表单弹窗里同时塞入「取消」「放弃修改」「保存」三个按钮。
- **标题。** [DialogContent 与 DialogHeader](../web/src/components/ui/dialog.tsx#L51) 分别注册隐藏和可见标题。建议只用一个命名来源，定制标题也要接入。公告详情的[返回箭头](../web/src/pages/games/game_id/challenges/_blocks/notice-card.tsx#L370)应读作「返回公告列表」，目前读作「取消」。简短风险文案关联给弹窗，长 Markdown 不整段绑定。去掉全局强制的 `aria-describedby={undefined}`，按内容决定。
- **可复用依据。** [实例弹窗](../web/src/pages/admin/instances/instance-dialog.tsx#L203) 已区分「详情 ×」和「取消／停止」，并处理等待态。[基础权限弹窗](../web/src/pages/admin/auth/_blocks/basic-grant-settings.tsx#L86) 已有限高、滚动和保存中拦截，欠取消按钮。优先把这些行为沉到共享层。

<a id="drafts"></a>
## 2. 保存、放弃和未保存提示

**已有数据的页面编辑区，建议改动后显示「放弃修改」；一个独立保存区只给一个静态黄点和一处「有未保存的更改」文字。** 登录、搜题、发验证码、提交 Flag 和立即执行的操作不套这个模式。

| 状态 | 给用户看的反馈 | 操作与数据 |
| --- | --- | --- |
| 加载中或初次失败 | 骨架或「加载失败，重试」 | 不允许把空默认值保存回去 |
| 未改，或手动改回原值 | 无黄点，留出稳定的操作栏位置 | 保存禁用，隐藏放弃，无离开提示 |
| 已改 | 静态 6–8 px 黄点配普通前景文字，状态区用 `role="status"` | 显示「放弃修改」和「保存」，后者始终是主操作。表单无效时给出具体可见原因 |
| 正在保存 | 「保存中…」 | 防重复，短请求锁定对应输入和放弃。允许继续输入的编辑器必须保留请求发出后的新编辑 |
| 成功 | 一次简短结果提示 | 以服务端确认值更新缓存和基准。若有更新的本地编辑，仍显示未保存 |
| 失败或后台数据变化 | 失败可重试，远端冲突明确提示 | 保留草稿，禁止无条件重置。冲突时提供查看或载入最新值的选择 |
| 主动放弃 | 恢复最近一次确认值，清除校验和本地暂存 | 留在当前页。长文、脚本等难恢复内容先确认。独立上传、开关等已生效的操作不回滚 |
| 准备离开 | 仅当草稿会丢失时显示「放弃未保存的修改？」 | 站内返回、切页、切对象和弹窗关闭走同一规则。刷新或关闭标签页按需启用浏览器原生提醒 |

**多区页面。** 参考[登录方式](../web/src/pages/admin/auth/_blocks/login-methods.tsx#L78)与[当前方式底部](../web/src/pages/admin/auth/_blocks/registration-rule.tsx#L133)。切换后仍保存草稿时，导航项可附点和可访问文本，不要反复弹确认。每个保存或放弃只影响当前对象，整体离开时检查全部未保存区域。点与文字不能分离，避免和[公告未读](../web/src/pages/games/game_id/challenges/_blocks/notice-card.tsx#L185)的闪动黄点混淆。参考 [WCAG 对颜色传意的说明](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)。

**立即生效的操作。** 比赛暂停、黑灯模式、头像与附件上传、邮箱验证状态等与草稿分区，必要处注明「立即生效」。操作中显示进度，失败恢复原状态，完成后只刷新相关数据。高影响操作另做确认。表单弹窗用「取消」处理退出，不再放一个行内重置。

**实现前提。** [集群访问](../web/src/pages/admin/cluster/access.tsx#L61)展示了 `isDirty` 和保存后 `reset(response)`，[网络策略](../web/src/pages/admin/cluster/network.tsx#L64)展示了版本冲突、改回原值和[放弃操作](../web/src/pages/admin/cluster/network.tsx#L307)。可以共享操作栏和离开判断，保留各业务的比较逻辑。

1. 按对象 ID 和保存范围建立基准，只比较会提交的内容。统一空值、日期、无序权限集合，过滤仅供渲染的 `_key`，有业务顺序的数组保留顺序。优先用 `field.onChange`，程序化用户编辑明确更新 dirty 状态。
2. 首次取数、已确认换对象、保存成功、明确放弃可以更新基准。同一对象后台刷新时，干净表单可同步，有修改则保护草稿。不要在 `finally` 无条件刷新再整表 `reset`。
3. 页面统一收集有改动的区域，站内导航用路由拦截，浏览器离开按需监听 `beforeunload`。不要拦截保留草稿的筛选、预览或页内切换。不要持久化密码、令牌或 Flag。

<a id="reproduced"></a>
## 3. 已复现，建议按顺序修

以下使用本地 Chromium 和模拟接口。「实测」指浏览器实际渲染、焦点、请求选择或输入变化，不代表真实后端已执行任何写入。

| 编号 | 操作与观察 | 修复完成的判断 |
| --- | --- | --- |
| 01 | [题目预览](../web/src/components/widgets/challenge-dialog/submit-section.tsx#L139)输入相同内容，点击发到 `/api/management/submissions/debug`，按 Enter 发到 `/api/submissions` | 两种操作经过同一个提交函数，调试只走调试路径。普通、比赛、调试三种模式各测点击、回车、中文输入法确认和连按 |
| 02 | [比赛入口](../web/src/pages/games/game_id/index.tsx#L159)与[赛题页](../web/src/pages/games/game_id/challenges/index.tsx#L306)都写「距冻结还有」。设置 1 小时后冻结、3 小时后结束，分别看到约 3 小时和 1 小时 | 统一阶段与目标时刻。未开始看开始，进行中看冻结，冻结后看结束。若无独立冻结阶段，文案和目标同步切到结束 |
| 03 | [编辑比赛](../web/src/pages/admin/games/game_id/index.tsx#L107)先改标题为「编辑中的比赛名称」，再用[侧栏暂停](../web/src/pages/admin/games/game_id/layout.tsx#L104)。请求只发了 `paused`，刷新后标题恢复「春季赛」 | 立即操作不动其他草稿，保存失败也不清输入。补测海报、图标、队伍头像和刷新 |
| 04 | [Markdown 上传](../web/src/components/ui/markdown-editor.tsx#L235)延迟响应，在占位符前输入新文字。上传返回后，个人简介退回原文，新文字和图片引用都消失 | 使用编辑器位置映射或每次上传的唯一标记，只改当前文档中的相应片段。用户删掉占位则不回填。验证并发、失败、上传中保存 |
| 05 | [创建用户](../web/src/pages/admin/users/_blocks/create-dialog.tsx#L93)在 375 × 667 的弹窗高度 974 px，顶部约 −153 px，按钮从 y=760 开始。滚轮滚动后位置不变。1280 × 720 也切掉上沿 | 320–390 宽及矮屏能到达第一个字段、最后一项和操作栏，软键盘弹出后仍可提交或退出 |
| 06 | [练习场](../web/src/pages/playground/challenge_id/index.tsx#L166)在 390 宽看不到提交和笔记，附件与实例也在隐藏区。[团队](../web/src/pages/games/game_id/team/layout.tsx#L148)在 768 宽丢失成员入口和准备、离开、解散操作。[比赛管理](../web/src/pages/admin/games/game_id/layout.tsx#L152)在 1024 宽没有暂停、黑灯模式和重算 | 练习场用可切换的题面与笔记，保留提交及实例入口。团队和比赛管理复用桌面命令清单，在窄屏加操作菜单，保留原权限和禁用条件 |
| 07 | [删除认证服务](../web/src/pages/admin/auth/_blocks/delete-service.tsx#L75)、[管理侧删除邮箱](../web/src/pages/admin/users/user_id/emails/_blocks/delete-dialog.tsx#L24)打开即聚焦唯一的「确认」。后者模拟 HTTP 400 后按钮一直禁用 | 初始焦点放在取消，写操作防重，失败后原框可重试。对照[用户侧删除邮箱](../web/src/pages/account/settings/emails/_blocks/delete-dialog.tsx#L24)的异常处理 |
| 08 | [日期控件](../web/src/components/ui/datetime-picker.tsx#L655)在创建比赛里只翻到下月再按 Esc，空的开始时间被写成下月 1 日零点。7 个调用点共用 | 翻月只改显示月份，选日、明确改时间或清空才提交字段值。验证已有日期和空日期 |
| 09 | [平台关键词](../web/src/pages/admin/platform/index.tsx#L232)输入最后一项后直接点保存，请求仍只有旧数组。标题改动后切页再返回也没有保留或提醒 | 与[邮件白名单](../web/src/pages/admin/mailbox/index.tsx#L346)统一提交未完成标签的规则，支持中文输入法。检查题目标签、回车和鼠标提交 |
| 10 | [创建用户](../web/src/pages/admin/users/index.tsx#L132)输入后 Esc 退出重开为空，[创建令牌](../web/src/pages/account/settings/personal-access-tokens/index.tsx#L96)则保留上次名称。两处均无可见取消 | 创建时所有退出方式都直接关闭，重新创建从干净默认值开始 |
| 11 | [登录](../web/src/pages/account/login/_blocks/login-form.tsx#L138)在开启邮件找回、375 宽时空提交，中英两种语言的密码错误都与「忘记密码」重叠 | [FormMessage](../web/src/components/ui/form.tsx#L141)默认改到字段下方文档流，用可读的错误色并允许换行，保留找回入口 |
| 12 | 同样的冷启动 HTTP 400，重试结束后[比赛](../web/src/pages/admin/games/index.tsx#L215)和[题目](../web/src/pages/admin/challenges/index.tsx#L222)显示没有数据、数量为 0。[用户表](../web/src/pages/admin/users/index.tsx#L203)明确失败并可刷新 | 初次加载、加载失败、真空、筛选无匹配、旧数据刷新分别渲染。没有成功结果时不要报零 |
| 13 | 比赛列表用键盘展开状态筛选并向下移动，焦点在「启用」时该项背景仍透明、轮廓为 none。其控件名读作 `form.enabled._` | [Select](../web/src/components/ui/select.tsx#L176)与[Combobox](../web/src/components/ui/combobox.tsx#L250)用已定义的高亮色或补 token，支持键盘高亮、当前选中和禁用态。补全标签翻译 |
| 14 | [题目预览](../web/src/components/widgets/challenge-dialog/index.tsx#L118)可见题名但辅助功能树显示无名 dialog。个人资料的[编辑器工具栏](../web/src/components/ui/markdown-editor.tsx#L369)有 7 个无名按钮，编辑区本身也是无名 textbox | 由可见标题命名弹窗。给每个按钮本地化动作名、必要的提示，编辑区将标签绑定到实际可编辑节点 |

<a id="details"></a>
## 4. 同类组件还有哪些差异

下表以代码审查为主。与第 3 节重合的场景有浏览器证据，其他是迁移时需验证的风险或设计选择。

| 编号 | 现状与位置 | 建议 |
| --- | --- | --- |
| 15 | [移除赛题](../web/src/pages/admin/games/game_id/challenges/_blocks/columns.tsx#L220)成功调用「比赛 {{title}} 删除成功」，传入的却是题名 | 用[现有赛题移除语句](../web/public/locales/zh-CN/game.yaml#L217)，操作写「从比赛移除」，与删除题库题目区分。Toast 标题说结果，描述只补原因或恢复办法 |
| 16 | [撤销个人令牌](../web/src/pages/account/settings/personal-access-tokens/index.tsx#L316)、[禁赛](../web/src/pages/admin/games/game_id/teams/_blocks/columns.tsx#L353)、[标记作弊或错误](../web/src/pages/admin/games/game_id/submissions/_blocks/columns.tsx#L332)可以单击触发。部分仅有图标 | 高影响操作明确目标和后果，待确认后执行。可逆且低影响的开关允许直接操作并回滚。避免所有开关都二次确认 |
| 17 | [注销账号](../web/src/pages/account/settings/delete/index.tsx#L185)、[人机验证设置](../web/src/pages/admin/captcha/index.tsx#L272)、[检查器](../web/src/pages/admin/challenges/challenge_id/checker/index.tsx#L212)、[计分](../web/src/pages/admin/games/game_id/challenges/_blocks/edit-dialog.tsx#L415)的提交按钮未接入 loading。选题入赛的 [loading 被注释](../web/src/pages/admin/games/game_id/challenges/_blocks/create-dialog.tsx#L177) | 使用同一请求中状态守卫按钮和提交函数。按行锁定，错误恢复，上传通知 ID 按任务区分 |
| 18 | [找回密码](../web/src/pages/account/forget/_blocks/forget-form.tsx#L79)和[添加邮箱](../web/src/pages/account/settings/emails/_blocks/create-dialog.tsx#L87)对申请验证码的校验、发送中和重发倒计时不同 | 复用发送逻辑，展示等待时间、失败原因。账号、密码、验证类动作不用草稿栏，也不记录敏感输入 |
| 19 | [FormControl](../web/src/components/ui/form.tsx#L105)可能引用未渲染的说明；[注销账号](../web/src/pages/account/settings/delete/index.tsx#L132)有标签却未绑定输入；权限清单、富文本和复合下拉常只绑定外壳 | 给实际焦点节点命名和绑定已存在的错误说明。权限组使用 fieldset/legend 等组语义。错误位置统一后移除局部负偏移 |
| 20 | [练习场卡片](../web/src/pages/playground/index.tsx#L347)是绑定点击的 div，[比赛卡片](../web/src/pages/games/game_id/challenges/index.tsx#L387)使用 button。[头像操作](../web/src/pages/account/settings/index.tsx#L285)靠悬停发现 | 导航用 Link 并保留来源，弹窗用 button。图标配可访问名称，触摸和键盘也能发现操作。不要用 tooltip 代替标签 |
| 21 | [练习场检索](../web/src/pages/playground/index.tsx#L43)查询键漏标题和标签，混用点击检索与即时筛选。[团队列表](../web/src/pages/admin/games/game_id/teams/index.tsx#L193)未一致重置页码 | 明确待输入值和已应用筛选，查询键包含完整生效条件。筛选、排序或每页条数变化回第一页，数据减少时修正实际请求页和 URL |
| 22 | [分页](../web/src/components/ui/pagination.tsx#L144)有视觉高亮，缺页码当前态和前后页名称。实测 375 宽、24 页、第 12 页，分页条宽 356 px，挤占右侧留白 | 加本地化前后页名称、`aria-current="page"` 与每页条数标签。窄屏显示上一页、当前/总页、下一页。固定宽表操作列，特别是[赛事通知](../web/src/pages/admin/games/game_id/notices/index.tsx#L182) |
| 23 | 全局 [QueryCache](../web/src/utils/query-client.ts#L5)有错误提示，页面仍可能显示空态或持续等待。[平台](../web/src/pages/admin/platform/index.tsx#L172)、[邮箱](../web/src/pages/admin/mailbox/index.tsx#L130)、[验证码](../web/src/pages/admin/captcha/index.tsx#L111)以 `!config` 表示加载，赛题[抑制全局错误](../web/src/pages/games/game_id/challenges/index.tsx#L95)后只显式处理两类状态 | 首屏失败留页内重试；有旧数据时保留并标明刷新失败。参照[附件列表](../web/src/pages/admin/challenges/challenge_id/attachments/index.tsx#L193)和[积分榜](../web/src/pages/games/game_id/scoreboard/index.tsx#L145) |
| 24 | [比赛列表](../web/src/pages/games/index.tsx#L77)合并冻结与进行中，[赛题](../web/src/pages/games/game_id/challenges/index.tsx#L323)和[管理列表](../web/src/pages/admin/games/_blocks/columns.tsx#L115)分别用红色和中性色表示结束 | 统一未开始、进行中、冻结中、已结束四个显示状态。正常结束用中性，暂停和黑灯模式独立展示。参赛资格仍按业务条件判定 |
| 25 | 管理端创建用户、题目、比赛和认证服务常为绿色「确认」，创建通知为主色「保存」。[删除通知](../web/src/pages/admin/games/game_id/notices/_blocks/columns.tsx#L139)与删除用户的填充强度不同 | 普通主动作用 primary solid，次动作用 outline，工具动作用 ghost。红色留给破坏性动作。按钮说「创建比赛」「发布通知」「删除用户」。绿用于成功状态或明确的正向业务决策 |
| 26 | [按钮](../web/src/components/ui/button.tsx#L62) sm/md/lg 为 36/40/44 px，[输入框](../web/src/components/ui/text-field.tsx#L68) sm/md 为 40/48 px。概览统计卡片有[强悬停阴影](../web/src/pages/admin/index.tsx#L34)却不可点击 | 规定组合高度。紧凑并排用 40 px 的 Field sm 和 Button md，表格与图标工具用 36，独立主操作用 44。普通输入用 48，附加操作跟随 Field。只给可操作卡片明显悬停反馈 |
| 27 | [主题](../web/src/styles/main.css#L18)缺 accent 相关定义，波及下拉、日期、日历、Item、[骨架](../web/src/components/ui/skeleton.tsx#L7)。浅色实心按钮配当前前景，warning 约 2.39∶1，success 约 3.46∶1，error 约 3.43∶1 | 优先使用有效 token，核查 [Badge 的 text-md](../web/src/components/ui/badge.tsx#L40) 和 [Sidebar 的 text-sidebar-foreground](../web/src/components/ui/sidebar.tsx#L171) 等无对应样式的类名。区分浅底文字、实色背景的前景色与装饰色。普通小字以 [WCAG 的 4.5∶1](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) 为验收目标，亮暗主题分别测量 |
| 28 | [文档语言固定为英文](../web/index.html#L2)。[验证码刷新](../web/src/components/widgets/captcha.tsx#L196)的 `common:refresh` 和[比赛筛选](../web/src/pages/admin/games/layout.tsx#L74)的 `game:form.enabled._` 四语均缺。注销导航和[标题「移除存档」](../web/public/locales/zh-CN/user.yaml#L249)术语不同。[比赛文案](../web/public/locales/zh-CN/game.yaml#L41)还混用了「黑夜」和「黑灯」 | 随语言切换更新 lang。统一操作名、时长与时刻、日期格式、数量和图标名称。补齐繁中、日文的错误及上传提示，避免无声回退 |
| 29 | [首页](../web/src/pages/index.tsx#L17)感知减弱动态效果，实测开启后[背景](../web/src/pages/_blocks/background/styles.css#L32)仍有 10 个浮动动画。练习场返回和[比赛入场](../web/src/pages/games/_blocks/entrance.tsx#L26)还依赖延时 | 用同一个动态偏好关闭非必要漂浮、缩放和跳转等待，保留加载反馈。亮暗主题、窄屏、键盘都测过再推广 |

<a id="inventory"></a>
## 5. 迁移清单

### 弹窗

仅统计模态弹窗。选择器、日期面板、下拉菜单等临时浮层不需要底部取消。以 JSX 中的 `<Dialog>` 根节点计数，26 个文件共 34 处。共享内容、多分支和响应式入口会造成数量不同于实际业务功能数。共 4 处包含 × 分支，只有实例停止的可确认分支提供底部取消。其余 30 处没有 × 或底部取消，仍可能通过 Esc 或遮罩退出。

| 分组 | 数量 | 对应入口 |
| --- | --- | --- |
| 账号与团队表单 | 4 | [个人邮箱添加、验证](../web/src/pages/account/settings/emails/index.tsx#L178)，[创建个人令牌](../web/src/pages/account/settings/personal-access-tokens/index.tsx#L340)，[建队／入队共用一框](../web/src/pages/games/game_id/index.tsx#L320) |
| 后台表单 | 10 | [认证服务创建](../web/src/pages/admin/auth/index.tsx#L151)、[基础权限设置](../web/src/pages/admin/auth/_blocks/basic-grant-settings.tsx#L86)，创建[题目](../web/src/pages/admin/challenges/index.tsx#L102)、[比赛](../web/src/pages/admin/games/index.tsx#L98)、[用户](../web/src/pages/admin/users/index.tsx#L132)，[管理员添加邮箱](../web/src/pages/admin/users/user_id/emails/index.tsx#L220)，[赛事加题](../web/src/pages/admin/games/game_id/challenges/index.tsx#L227)、[计分编辑](../web/src/pages/admin/games/game_id/challenges/_blocks/columns.tsx#L275)，通知[创建](../web/src/pages/admin/games/game_id/notices/index.tsx#L126)、[编辑](../web/src/pages/admin/games/game_id/notices/_blocks/columns.tsx#L90)。仅基础权限有 × |
| 专用确认 | 12 | 删除[个人邮箱](../web/src/pages/account/settings/emails/index.tsx#L196)、[管理侧邮箱](../web/src/pages/admin/users/user_id/emails/index.tsx#L232)、[认证服务](../web/src/pages/admin/auth/_blocks/delete-service.tsx#L75)、[附件](../web/src/pages/admin/challenges/challenge_id/attachments/attachment-actions.tsx#L54)、[题目](../web/src/pages/admin/challenges/_blocks/columns.tsx#L423)、[比赛](../web/src/pages/admin/games/_blocks/columns.tsx#L399)、[用户](../web/src/pages/admin/users/_blocks/columns.tsx#L301)、[通知](../web/src/pages/admin/games/game_id/notices/_blocks/columns.tsx#L110)，[从比赛移除题目](../web/src/pages/admin/games/game_id/challenges/_blocks/columns.tsx#L297)，[解散团队、离开团队、准备](../web/src/pages/games/game_id/team/layout.tsx#L253)。全部只有主按钮，11 处写「确认」。前 4 处接入 loading，其余 8 处未接入 |
| 阅读与导航 | 4 | [通用长文](../web/src/components/widgets/content-dialog.tsx#L40)、[公告板](../web/src/pages/games/game_id/challenges/_blocks/notice-card.tsx#L168)、[积分趋势图](../web/src/pages/games/game_id/scoreboard/_blocks/champion-chart.tsx#L331)、[移动侧栏](../web/src/components/ui/sidebar.tsx#L148)。公告板和趋势图有 × |
| 题目与实例 | 4 | [比赛题目](../web/src/pages/games/game_id/challenges/index.tsx#L379)、管理预览的[桌面](../web/src/pages/admin/challenges/challenge_id/layout.tsx#L185)和[窄屏](../web/src/pages/admin/challenges/challenge_id/layout.tsx#L114)入口，[实例详情／停止共用一框](../web/src/pages/admin/instances/instance-dialog.tsx#L203)。实例按状态提供 × 或「取消／停止」 |

### 表单

以**可反复编辑同一份已有数据的保存区**计数。登录方式按同一编辑组件计一次，创建和编辑共用的通知表单按一个编辑区计。共 19 个，含 16 个页面区域和 3 个弹窗。仅集群访问、网络策略、登录方式、基础权限这 4 个按改动限制保存，只有网络策略提供明确放弃操作。

| 区域 | 数量 | 迁移时特别检查 |
| --- | --- | --- |
| [个人资料](../web/src/pages/account/settings/index.tsx#L63)、[团队资料](../web/src/pages/games/game_id/team/index.tsx#L65)、[管理员编辑用户](../web/src/pages/admin/users/user_id/index.tsx#L49) | 3 | 头像即时操作不覆盖文本。权限集合按实际含义比较，切换用户时不可沿用上一个人的值 |
| 练习场笔记 | 1 | [笔记](../web/src/pages/playground/challenge_id/_blocks/note-section.tsx#L40)正文和公开性共同保存。初次加载前不要覆盖已输入内容，保存后更新缓存，预览不丢稿 |
| [平台](../web/src/pages/admin/platform/index.tsx#L72)、[邮件](../web/src/pages/admin/mailbox/index.tsx#L82)、[人机验证](../web/src/pages/admin/captcha/index.tsx#L68)、[认证服务详情](../web/src/pages/admin/auth/idp_id/index.tsx#L96) | 4 | 关键词、白名单、隐藏字段、脚本模板。密钥留空若表示不更新，不要当作清空 |
| [题目基本信息](../web/src/pages/admin/challenges/challenge_id/index.tsx#L69)、[检查器](../web/src/pages/admin/challenges/challenge_id/checker/index.tsx#L73)、[动态环境](../web/src/pages/admin/challenges/challenge_id/instance/index.tsx#L138)、[题解](../web/src/pages/admin/challenges/challenge_id/writeup/index.tsx#L35) | 4 | 标签、模板、容器增删、端口与环境变量、长文，附件独立生效 |
| [比赛基本信息](../web/src/pages/admin/games/game_id/index.tsx#L97)、[赛题计分](../web/src/pages/admin/games/game_id/challenges/_blocks/edit-dialog.tsx#L99)、[通知编辑](../web/src/pages/admin/games/game_id/notices/_blocks/notice-form-dialog.tsx#L159) | 3 | 暂停、黑灯模式、海报独立生效。计分和通知是弹窗，按取消路径保护输入 |
| [集群访问](../web/src/pages/admin/cluster/access.tsx#L61)、[网络策略](../web/src/pages/admin/cluster/network.tsx#L64) | 2 | 访问方式切换与隐藏地址，网络策略的版本冲突、范围草稿和影响提示要保留 |
| [登录方式](../web/src/pages/admin/auth/index.tsx#L75)、[基础权限弹窗](../web/src/pages/admin/auth/_blocks/basic-grant-settings.tsx#L36) | 2 | 前者每个方式独立保留草稿，后者单选并保存，避免全页一起重置 |

**代码口径不同。** 32 个文件中有 33 次 `useForm`，其中 16 次用于上表，网络策略、登录方式、基础权限另用手写状态。17 次用于一次性流程，涵盖登录、两种注册、找回密码、两处改密、注销、创建令牌、三种邮箱操作、后台创建服务／题目／比赛／用户、建队和入队。它们需要验证、防重和合理的取消路径，无需常驻「放弃修改」。另有选题入赛、Flag 提交、附件与头像等非 `useForm` 交互。

**迁移陷阱。** 仅集群访问直接读取 `formState.isDirty`。在 [IdP 模板](../web/src/pages/admin/auth/idp_id/index.tsx#L410)、[检查器模板](../web/src/pages/admin/challenges/challenge_id/checker/index.tsx#L170)、[动态环境](../web/src/pages/admin/challenges/challenge_id/instance/index.tsx#L149)、[计分奖励](../web/src/pages/admin/games/game_id/challenges/_blocks/edit-dialog.tsx#L140)、[笔记](../web/src/pages/playground/challenge_id/_blocks/note-section.tsx#L85)共发现 12 处 `form.setValue` 未显式设置 `shouldDirty`。只改保存按钮的 disabled 会漏掉这些用户编辑。源码未见统一的 `useBlocker` 或 `beforeunload` 保护。

<a id="tests"></a>
## 6. 建议拆分和验收

| 顺序 | 交付范围 | 最小验收 |
| --- | --- | --- |
| 先修行为错误 | 01–04、08–09、15 | 拦截请求对比点击与回车，固定时钟跨冻结点，模拟慢上传、另一操作刷新、失败与重试。没有意外写入或输入回退 |
| 第一批组件 | 05、07、10、14、16–17 | 以创建用户、删除邮箱、实例详情为样例。测 Tab 循环、Esc、遮罩、初始焦点、关闭归还、双击、失败保留、极矮屏滚动 |
| 同期补齐窄屏 | 06、20、22 | 390、768、1024、1280、1440 宽度对照相同权限下的操作清单，窄屏真实软键盘复测 |
| 第二批组件 | 19 个编辑区与 11、18–19 | 先试平台、比赛和笔记三种保存方式。测试改回原值、局部放弃、多区切换、离开、并发刷新和提交过程中再次输入 |
| 逐页统一 | 12–13、21、23–29 | 多语言、亮暗、减弱动态、无鼠标、长文本。区分空数据与请求失败，切页后筛选及结果一致 |

### 覆盖与限制

- 以 [前端路由](../web/src/routers/index.tsx) 和 [项目设计约定](../.agents/skills/frontend-design/SKILL.md) 为入口。静态解析 `web/src` 下全部 308 个 TS/TSX 文件（含 186 个 TSX），检查 6 份 CSS 与四语 48 份 YAML。重点追踪共享组件、页面、异步请求和数据回填。后端、生成物、依赖与示例 Lua 的业务逻辑不在设计审查范围内。
- 语法树统计声明位置，不按列表行数展开。246 处 Button、11 处 Table、10 处 Pagination、116 处 FormField、108 处 FormMessage。错误消息中 95 处使用默认位置、3 处调高、10 处显式改为 static。图标按钮中 63 处显式传 icon 且自身无子内容，24 处未直接标注名称或 title。上层触发器可能补上名称，该数字是复核清单。
- 以本地 i18next 禁用回退、`count=1` 核对 1,253 次带命名空间的静态翻译调用，去重 855 键。830 键四语都有，23 键同时缺繁中和日文，2 键四语均缺。动态拼接、其他复数和运行时错误映射需另测。
- 本地 Vite + 无头 Chromium，模拟登录态与业务数据，拦截 API 请求。走查 50 个页面或流程入口（含第三方认证模拟跳转与 404，排除两条旧址重定向）。部分页面只测首屏或空数据。重点按上表复现，包括 375 × 667、390 × 844、768、1024、1280 × 720、1440 × 900 等视口。亮暗与中英文为抽样。对比度为浏览器解析主题色转 sRGB 后的估算。
- 未连接真实业务后端，未穷举角色、比赛阶段和数据量。尚未在真实触屏、软键盘、Safari、Firefox 或屏幕阅读器上验证。可访问性证据来自 DOM、焦点轨迹和 Chromium 辅助功能树。
