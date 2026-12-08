  # devframe-ui-annotator 实现计划 {#armb5FWC}
  
  第一轮六条全部落地，第五条评论我把「复用 inspect」和「会话选择」都查过了，结论在 2、3 节。投递按你最后那句定成通用优先。看完在页面底部提交，我就照这份计划开工。
  
  ## 1. 已定 {#1VQtgKCr}
  
  | 决策 | 结果 | 来源 |
  | --- | --- | --- |
  | 计划范围 | 覆盖 §17 全量，任务按可运行切片排序 | 你（推荐） |
  | 面板栈 | Vue + UnoCSS + @antfu/design | 你（评论「就用 vue」） |
  | 持久化 | 默认内存，`persistTo` 显式开启 | 你 |
  | style 采集 | 不进 v1，`AnnotationTarget.style` 从类型里删掉 | 你（agent 在项目里，只要定位） |
  | `devframe connect` 包装 | 不做，README 给一段提示词 | 你（推荐） |
  | 骨架与验证 | starter 布局，tsdown/vite + vitest + Playwright（React、Vue 两个 fixture） | 你（推荐） |
  | 包名与 wire 名 | 包 `devframe-ui-annotator`，id `ui-annotator`，挂载 `/__ui-annotator/` | spec §10 |
  | 投递默认 | 阻塞工具 `ui-annotator:wait`，上限 240s，超时返回 `timedOut: true` | spec §9 |
  | 遮蔽层 | 单宿主 + shadow root，捕获阶段拦点击，`pointer-events: none` | spec §8 |
  | 投递目标 | 只走通用 MCP 通路：阻塞工具加可选会话标签；宿主会话 sink 不做 | 你（聊天里：先支持像 pi、codex 这种更通用的 agent） |
  | 不做 | 跨域 iframe、截图、`@devframes/hub` 依赖 | spec §3 |
  
  ## 2. 这轮核对到的事实 {#9UOQL01_}
  
  你问「能不能直接复用 devframe 现有的组件 inspect」。答案是不能再引一个包进来，但有一份能抄的实现。
  
  - `plugins/inspect` 不是 DOM 检查器，它看的是 devframe 自己的 RPC 注册表、shared state 和 agent 表面（`src/node/rpc/functions/list-functions.ts` 那一套）。跟拾取元素无关。
  - `plugins/data-inspector` 名字里的 inspect 是对服务端活对象跑 jora 查询，也不碰 DOM。
  - 整个 devframe 仓里 `elementFromPoint` 只出现在 a11y 的构建产物里。平台没有导出任何拾取或高亮的公共 API。
  - 最接近的是 `plugins/a11y/src/client-script/overlay.ts` 的 `createOverlay()`：画环、编号 pin、scroll/resize 跟踪、`prefers-reduced-motion` 都齐了，正好是 spec §8 的一半。缺的是 shadow root（它是 `position: fixed` 的普通 div）、`ResizeObserver`/`MutationObserver` 的失效标记、以及整个拾取模式。**它是插件内部文件，不走包导出**，而 spec G5 要求只依赖 `devframe`。所以做法是抄它的环形与跟踪思路，不引依赖。
  - 阻塞工具可行：MCP 适配层（`packages/agentic/src/mcp/build-server.ts`）没有给 tool call 设任何超时，`devframe connect` 的 `timeoutMs` 只用于启动时探测端口。240s 的上限只由 MCP 客户端自己决定。
  - 但 devframe 的「clients」是浏览器标签页（`devframe:agent:list-clients`，`packages/devframe/src/node/client-agent.ts`），不是编码 agent 的会话，MCP 层也没记录 `clientInfo`。所以你想要的「选同根的 agent 会话」不是 devframe 能直接给的，见下一节。
  - spec 侧对得上的：`IN_PAGE_CHANNEL_VERSION = 2`；页面脚本 `createPageScriptChannel` / 面板 `connectPanelChannel` 的函数与事件方向跟 §7 一致；a11y 的 `defineDevframe({ dock: { clientScript: { importFrom } }, clientAssets, cli, setup })` 就是 §10 那个形状；`bin.mjs` 里 `createCac(devframe)` 直接给出 `dev` / `build` / `mcp`。
  
  ## 3. 投递：只走通用 MCP 通路 {#IvRV-myQ}
  
  你问过「在 devframe 里选一个和 dev server 同根的 agent session」，我当时拆成三档。你最后那句定了方向：v1 先服务像 pi、codex 这种通用 agent。这条把宿主 sink 整个排除了。
  
  - **用的是什么。**一个阻塞工具 `ui-annotator:wait`，可选参数 `session` 由 agent 自报（项目名或模型名，不填也行）。队列按会话分桶，面板显示「谁在等」，你能把一条批注指定给某个等待者，默认给最早的那个。不依赖任何宿主的 API 和凭据，pi、codex、Claude Code 接法一致。
  - **为什么不做宿主 sink。**按项目根找会话确实能做出「直接注入一轮」的效果，但它要每个宿主一套实现和凭据，与通用优先冲突；它也不是 MCP 能给的东西，一旦进来这个包就变成某个宿主的插件。
  - **代价，写清楚。**agent 必须先调 `wait` 才收得到，不调就什么也不会发生。这是通用路线唯一的补救点，靠 README 里一段可粘贴的提示词（T16）。
  
  ## 4. 四个里程碑 {#hWtLmISR}
  
  | 里程碑 | 做完之后能做什么 | 任务 |
  | --- | --- | --- |
  | M1 端到端骨架 | 在 React fixture 上拾取一个元素、在面板写评论、正在 `wait` 的 agent 一秒内拿到它 | T1–T3、T6–T10、T13 |
  | M2 遮蔽层完整 | hover 环、Alt 下钻、编号 pin、滚动/容器 resize 跟随、元素被移除后标灰虚线、Esc 取消 | T4、T5、T11 |
  | M3 投递与持久化 | 四个 sink 各自可用，sink 失败挂在批注上；设了 `persistTo` 重启还在 | T12 |
  | M4 面板完整 + 验收 | §17 每一条都有自动化证据，README 能直接照做 | T14–T16 |
  
  ## 5. 任务 {#ByY0HmtT}
  
  ### T1 仓库骨架 {#E7e8wPw0}
  
  - 文件：`package.json`、`tsconfig.json`、`eslint.config.js`、`vitest.config.ts`、`playwright.config.ts`、`.gitignore`、`README.md`（先占位）、`bin.mjs`。
  - 做什么：从 `starter/` 抄布局。`exports` 五项（`.`、`./client-script`、`./cli`、`./node`、`./package.json`），`peerDependencies.devframe: ^1.4.0`，`files: ["bin.mjs", "dist"]`。`bin.mjs` 只做 `createCac(devframe)`。
  - 验收：`pnpm build` 产出 `dist/node/index.mjs` 与 `dist/client-script/index.mjs`；`node bin.mjs --help` 打印 dev/build/mcp 三个子命令。
  
  ### T2 共享类型与通道协议 {#5al0qy-q}
  
  - 文件：`src/shared/types.ts`、`src/shared/protocol.ts`、`src/shared/base-path.ts`。
  - 做什么：`Annotation` / `AnnotationTarget`（去掉 `style`）、`AnnotationStatus`；`ANNOTATE_CHANNEL = 'ui-annotator:channel'`、`AnnotateProtocol`（§7）、`DEFAULT_ID`、`BASE_PATH = '/__ui-annotator/'`。
  - 验收：两侧都只从这里 import 名字，没有任何字符串字面量散落在实现里（用 grep 证明）。
  
  ### T3 选择器与上下文采集 {#Dzayb6xD}
  
  - 文件：`src/client-script/capture.ts` + `test/capture.test.ts`。
  - 做什么：§14 的四级策略产出 `selectorChain`；`description` 取 `tag.class`；`outerHTML` 按 `maxHtmlChars` 截断；`boundingBox`。拒绝自动生成 id 的正则按 §14 写。
  - 验收：单测覆盖 data 属性优先、自动 id 被拒、无 id 时退到 `nth-of-type` 路径、链上第二个候选能命中。
  
  ### T4 组件解析 {#-FNsI3y5}
  
  - 文件：`src/client-script/component.ts`。
  - 做什么：从 `__vueParentComponent`（Vue 2/3）与 `__reactFiber$` 往上找最近的函数组件，取名字与 `__source` 里的 file/line（只有 dev 构建有）。取不到就返回 `undefined`，不猜。
  - 验收：两个 fixture 各点一个按钮，`component.name` 分别是 `SubmitButton` 与 `PrimaryButton`；production 构建下为 undefined。
  
  ### T5 遮蔽层 {#wo2f5Z9u}
  
  - 文件：`src/client-script/overlay.ts`。
  - 做什么：`documentElement` 下挂一个 `position: fixed` 宿主 + `attachShadow({ mode: 'open' })`，三层（hover / pins / flash）。hover 环 2px 加 `tag.class` chip，`pointermove` 经 rAF 节流。pin 编号环；`setPins` 整表替换。跟踪：window 的 `scroll`/`resize`（`capture: true, passive: true`）、documentElement 上的 `ResizeObserver`、`document.body` 子树的 `MutationObserver`。元素消失的 pin 转 stale，画虚线环。`matchMedia('(prefers-reduced-motion: reduce)')` 关掉滚动与过渡。首次有 pin 才挂监听，清空即摘。根 `aria-hidden`，pick 模式挂一个 `role="status"` 的 live region。
  - 验收：e2e 里滚容器、改窗口、把元素从 DOM 删掉，三种情况下 pin 的位置与状态都对；空闲页面 `getEventListeners` 式的检查换成「清空 pin 后监听数回到零」（用注入的 spy 计数）。
  
  ### T6 拾取器 {#BJ2S7yZy}
  
  - 文件：`src/client-script/picker.ts`。
  - 做什么：`pointermove` 走 `capture: true`，目标用 `elementFromPoint` 取，避开应用自己的 `pointer-events` 与层级。`click` 在捕获阶段 `preventDefault` + `stopImmediatePropagation`。按住 Alt 下钻到该点最深子元素。`Escape` 与右键取消并 `emit('pick-cancelled')`。点中后 `emit('picked', target)` 并退出 pick 模式。
  - 验收：React 与 Vue fixture 各自注册一个 `click` 计数器，拾取后计数仍为 0（§17 第一条）。
  
  ### T7 页面脚本入口 {#3DWVreVO}
  
  - 文件：`src/client-script/index.ts`。
  - 做什么：`createPageScriptChannel<AnnotateProtocol>` 注册 `start-pick`/`stop-pick`/`set-pins`/`highlight`/`clear-highlight`。监听 `popstate` 与 `pushState`/`replaceState` 包装，路由变化时 `emit('route-changed', location.pathname)`。默认导出即启动。
  - 验收：面板调用五个函数各一次，页面行为与返回都对；路由切换时面板收到事件。
  
  ### T8 store 与等待队列 {#_v3J2wxk}
  
  - 文件：`src/node/store.ts`、`src/node/queue.ts` + 两个单测。
  - 做什么：store 是 `Map` 加可选 `persistTo`（每次变更重写整份 JSON，先写临时文件再 rename）。队列：`wait({ timeoutSec, session })` 在队列非空时立即返回，否则挂起，超时返回 `{ annotations: [], timedOut: true }` 不抛错。`add` 时唤醒。
  - 验收（假时钟）：`add` 之后 1s 内 resolve；`timeoutSec` 到点返回 `timedOut: true`；两个会话各自只收到自己的。
  
  ### T9 RPC 命名空间 {#d8w0DTGk}
  
  - 文件：`src/node/rpc/functions/{list,add,update,remove,deliver}.ts`、`src/node/rpc/index.ts`。
  - 做什么：`buildServerFunctions(options)` 返回函数数组，由 `ctx.scope('ui-annotator')` 统一注册。`list` 带 `agent` 元数据并支持按 status 过滤；`add` 写 store 后走 sink；`deliver` 重跑某个 sink 并把错误记在批注上。`resolve-target` 不进 node 侧（见 7 节）。
  - 验收：直接调 handler 的单测覆盖五条；`update` 改状态后 `list` 立刻反映。
  
  ### T10 agent 表面 {#rbsDcPPb}
  
  - 文件：`src/node/agent.ts`，在 T13 的 `setup` 里调用。
  - 做什么：`ctx.agent.registerTool` 注册 `ui-annotator:list`（safety: read）与 `ui-annotator:wait`（`args: [s.object({ timeoutSec: s.optional(s.number()), session: s.optional(s.string()) })]`）；`ctx.agent.registerResource` 注册 `annotations`。
  - 验收：注册快照测试；`wait` 的 JSON-Schema 里能看到两个可选参数；resource 读取返回全表。
  
  ### T11 面板 SPA（M1 版） {#FakVzm_N}
  
  - 文件：`src/app/`（`main.ts`、`App.vue`、`vite.config.ts`、`index.html`）。
  - 做什么：`connectPanelChannel` 接页面脚本，`call('start-pick')`，收到 `picked` 后开评论框。`Attach` 调 RPC `add`，annotations 列表用 `rpc.sharedState('annotations')` 镜像（node 权威），不走流式通道。`base` 走 `vite: { base: './' }`，运行期从 `document.baseURI` 取路径，不硬编码挂载点。
  - 验收：M1 端到端：点 Start picking、点元素、写评论、Attach，一个挂着的 `wait` 在 1s 内返回该批注。
  
  ### T12 sink {#9zMOIXZX}
  
  - 文件：`src/node/sinks/{index,mcp-wait,http,file,command}.ts`。
  - 做什么：`DeliverySink` 接口按 §9.3。`mcp-wait` 常开且无 IO；`http` 用 `fetch` POST 加可选 headers；`file` 追加一行 JSON；`command` 用 `child_process.spawn` 把 JSON 写 stdin，带 `timeoutMs`。任何 sink 抛错都记在批注的 `deliveryError` 上并显示在面板，绝不让 `add` 失败。`command` 只有在 `config.command` 显式给出时才构造。
  - 验收：每个 sink 一个测试（本地 h3 服务收 POST、tmpdir 读写、`node -e` 回显 stdin）；把 http sink 指向死端口，批注仍然成功且带错误。
  
  ### T13 devframe 定义与 CLI {#9skMAZp2}
  
  - 文件：`src/node/index.ts`、`src/node/setup.ts`。
  - 做什么：`createAnnotateDevframe(options)` 返回 `defineDevframe({ id, name, version, packageName, importMetaUrl, icon, basePath, dock: { category: '~builtin', clientScript: { importFrom } }, clientAssets, cli: { command, port }, setup })`，`importFrom` 用 `createRequire(import.meta.url).resolve(pkgName + '/client-script')` 带 `fileURLToPath` 兜底。`setupAnnotate(ctx, options)` 注册 RPC、agent 表面与 sink。
  - 验收：`npx devframe-ui-annotator` 起服务，面板加载，dock 出现；宿主 Vite 应用挂载后行为一致。
  
  ### T14 面板 SPA（完整） {#C3dwQuv3}
  
  - 做什么：pin 列表（编号、描述、状态徽章）、点 pin 让页面滚动并闪环、状态切换 open/resolved、删除、sink 错误徽章、「谁在等」列表与收件人选择（按第 3 节的结果）、路由切换时把不属于当前路由的 pin 折叠。
  - 验收：a11y 式的键盘可用（Tab 走完面板、Esc 退出 pick），以及第 3 节选定方案的对应行为。
  
  ### T15 React / Vue fixture 与 e2e {#Uwe1F8g1}
  
  - 文件：`playground/{react,vue}/`、`e2e/*.spec.ts`。
  - 做什么：两个最小应用，各带一个点击计数器、一个深处嵌套的按钮、一个会定时重渲染移除节点的列表。
  - 验收：§17 前四条全部在这里断言，而不是手测。
  
  ### T16 README 与发布检查 {#KDdhkbas}
  
  - 做什么：安装、挂载（Vite 与 standalone 两种）、agent 提示词一段（「先调 `ui-annotator:wait` 再等我批注」）、`command` sink 的 RCE 警告、生产环境不要挂的提醒。
  - 验收：`pnpm why @devframes/hub` 无输出；`npm pack --dry-run` 只含 `bin.mjs` 与 `dist`；干净目录里 `pnpm add` 后 `npx` 能跑。
  
  ## 6. §17 逐条怎么证 {#ChSNH-wm}
  
  | 验收 | 证据 |
  | --- | --- |
  | hover 画环且不触发应用 click | `e2e/pick.spec.ts`（React、Vue 各一） |
  | 点中开评论框、Esc 取消 | `e2e/pick.spec.ts` |
  | pin 跟随滚动、窗口 resize、容器 resize | `e2e/tracking.spec.ts` |
  | 元素被移除标 stale 不崩 | `e2e/tracking.spec.ts` |
  | 批注 1s 内唤醒挂起的 wait | `test/queue.test.ts` + `e2e/delivery.spec.ts` |
  | 到点返回 timedOut 不抛 | `test/queue.test.ts` |
  | list 带 selectorChain 与 component | `test/rpc.test.ts` |
  | persistTo 跨重启 | `test/store.test.ts` + 一次真实重启的 e2e |
  | 只依赖 devframe | `pnpm why @devframes/hub`、`pnpm why @devframes/plugin-a11y` 均无输出 |
  | npx 独立可跑 | `e2e/standalone.spec.ts` |
  | 通用 agent 接得上（pi、codex） | 两个不同的 MCP 客户端各接一次 `__mcp` 端点，调 `list` 与 `wait` 都成功，会话标签区分得开 |
  
  ## 7. 我的判断（可推翻） {#zIckbng_}
  
  - **不拆 assets 包。**a11y 把面板放进 lockstep 的 `--assets` 包，是因为它在 devframe 仓库里跑统一发布；单包直接让 `clientAssets` 指 `dist/app` 更省事，发布也少一个包。
  - **面板用 **`sharedState`** 而不是流式通道。**批注列表是整表快照语义，sharedState 自带重连重放与去重，流式通道还得自己处理 seq。
  - `resolve-target`** 不进 node 侧。**它要问页面，而页面只能通过 in-page channel 被面板问到；做成 node 的 query 只会多一层转发。面板落 selectors，重解析在页面里做，失败标 stale。§11 那一行因此删掉。
  - **工具链用 **`vp`**。**`vp pack` 打 node 与 client-script 两个入口，`vite` 只打面板 SPA。devframe 生态默认 tsdown，但这是发在你名下的独立包，按你的栈走；打包器不影响任何公共 API。
  - **peer 区间 **`^1.4.0`**。**e2e 跑在对得上的版本上，升到 2 之前先看 channel 协议版本。
  - **类型里删掉 **`style`**。**留一个永远不填的可选字段，下一个人会以为它该被填。
  
  ## 8. 不在 v1 {#VbMv4MLU}
  
  - 宿主会话 sink：每个宿主一套 API 与凭据，与通用优先冲突（第 3 节）。
  - 跨域 iframe、截图、hub 消息面板。
  - 真正的推：MCP 给不了，别假装有。
  
  ## 9. 可以开工吗 {#-gScwfo_}
  
  决策都定了，计划落到 16 个任务和四个里程碑。批准之后我按 T1 到 T16 的顺序做，M1 跑通端到端就回来给第一份证据，不等全部做完。
  
  [chosen: 终端里说的：可以开工]
