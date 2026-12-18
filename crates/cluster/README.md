# 实例状态与生命周期

运行中的实例以 Kubernetes Pod / Service 为事实来源，不增加 SQL 实例表。题目、用户、队伍和比赛信息仍由原有数据库管理。

## 管理后台

「集群」管理当前部署连接的 Kubernetes 集群。首次注册的管理员自动获得 `management:cluster`。升级时，迁移仅向已同时拥有配置、题目、比赛和用户管理四项权限的账号补授集群管理权限。其他账号可由用户管理员单独授权。

| 权限 | 管理范围 |
| --- | --- |
| `management:cluster` | 查看集群概览，管理访问方式和网络策略，查看和停止任意题目实例 |
| `management:challenge` | 编辑题目，创建和管理自己的调试实例 |
| `management:config` | 管理平台配置、登录注册、邮箱和人机验证 |

访问方式通过 `GET` 和 `PATCH /api/management/cluster/access` 读写，请求和响应直接使用 `traffic` 和 `public_entry` 字段。`/api/management/configs` 已移除 `cluster` 字段。实例接口按操作鉴权，`GET /api/management/instances` 和 `POST /api/management/instances/{id}/stop` 需要集群管理权限，`POST /api/management/instances` 创建自己的调试实例需要题目管理权限。

- **概览**（`/admin/cluster`）按 Kubernetes 节点角色标签展示拓扑。完整节点清单需要服务账号在集群范围内拥有 `list nodes` 权限。缺少该权限时，页面从当前命名空间的活跃题目 Pod 汇总节点分布。CPU 和内存取自 `status.allocatable`，表示节点可分配给 Pod 的总量。
- **实例**（`/admin/cluster/instances`）支持按节点和状态筛选，也可搜索题目、团队、用户和实例 ID。概览按活跃实例计数，实例列表还会显示尚未清理的终态 Pod。
- **访问方式**（`/admin/cluster/access`）可选择 WebSocket 隧道（`proxy`，仅支持 TCP）或 NodePort 直连（`expose`，支持 TCP 和 UDP）。选手通过 [WebSocketReflectorX](https://github.com/XDSEC/WebSocketReflectorX) 使用隧道。NodePort 的公网地址填写选手可达的域名或 IP，端口由 Kubernetes 分配。保存访问方式只影响新实例。修改公网地址会更新所有 NodePort 实例展示的地址，现有 Service 和端口保持不变。

访问方式和公网地址只从数据库的 `configs` 记录读取。尚未设置时使用 WebSocket 隧道，公网地址为空。启用 NodePort 前请在后台填写公网地址，即使旧部署曾通过环境变量或配置文件指定该地址。切回 WebSocket 隧道时，后台保留已保存的公网地址供现有 NodePort 实例使用。命名空间和 Kubernetes 连接凭据仍由部署配置管理。

## 题目出站隔离

**部署者负责保障题目实例的网络隔离。**「集群 → 网络策略」中的同步状态仅表示 Kubernetes 中的出站规则是否与配置一致。平台不会创建临时 Pod 验证连通性，策略未同步或网段不可用也不会阻止创建练习、比赛或调试实例。

上线前请确认[集群网络插件支持并执行 NetworkPolicy](https://kubernetes.io/docs/concepts/services-networking/network-policies/)，自行核实同节点、跨节点、管理面、云元数据服务和公网入口的隔离效果。调整规则或更换网络插件后，请重新核实。平台只管理出站规则，保留 WebSocket 隧道和 NodePort 入口。

### 规则和配置

- `cds-internet-restricted` 默认隔离所有带 `cds/app=challenges` 的 Pod。缺少联网标签的实例同样受保护。仅 `cds/internet=true` 命中第二条 `cds-internet-allowed`，允许访问 `kube-system` 下带 `k8s-app=kube-dns` 的 DNS Pod（TCP 和 UDP 53），以及出站规则允许的 TCP 和 UDP 目标。公网 DNS 仍可通过公网规则访问。若集群使用 NodeLocal DNSCache，请单独核实 DNS 路径。
- 出站设置只从数据库读取，由「集群 → 网络策略」管理。启动时不会从环境变量或配置文件导入网段。已保存的配置继续生效。升级前如只在部署文件里设置了排除网段，请先在后台补入并核对，不要让旧版控制器与新版同时管理策略。
- **内置排除网段**默认覆盖私网、链路本地、共享地址空间和保留网段。联网题目如需访问集群外的内网服务，可在「内置网段例外」中填写单个 IP（如 `10.20.30.40`）或网段。取消勾选会解除整个网段的内置限制，可能暴露管理网络或云元数据服务。「恢复默认排除」清空内置例外，保留自定义排除项。上述更改在保存并同步后生效。
- **集群识别和自定义排除网段优先于内置例外**。平台自动收集节点 IP、Pod CIDR、ServiceCIDR、Kubernetes API 的 Service 和后端地址、集群连接地址及 NodePort 公网地址。请在「自定义排除网段」补充其他网络池、云设施、管理网和负载均衡地址。
- IPv4 和 IPv6 分开生成规则，IPv6 默认关闭。排除 `0.0.0.0/0` 或 `::/0` 会关闭对应地址族的外部访问，包括内置例外。缺少必要信息时不放行对应地址族。
- 在 `/admin/cluster/network` 保存会校验版本和网段，先持久化期望配置，再原地同步。同步失败可手动重试，后台每分钟检查偏差。修改公网地址也会刷新保护范围。同步影响**已有实例**的新连接，删除排除项或开启 IPv6 可能扩大访问范围。既有连接能否继续由网络插件决定。只接管旧版同名、同选择器的纯出站策略。其他策略若额外授予出站访问，需要运维处理，平台不会自动删除。

### 策略同步所需权限

平台后端除原先的实例管理权限外，还需以下 Kubernetes 权限。

| 作用域 | 资源 | 操作 |
| --- | --- | --- |
| 题目命名空间 | `networkpolicies.networking.k8s.io` | get、list、create、update |
| 集群 | `nodes`、`servicecidrs.networking.k8s.io`（v1） | list |
| default | `services/kubernetes`、`endpointslices.discovery.k8s.io` | 读取该 Service、列出 EndpointSlice |

新题目 Pod 禁用 Service Account 令牌自动挂载和 Service 环境变量注入。请核对准入插件没有另外注入令牌。需要这些环境变量的题目应显式配置。旧 Pod 需要重建才能获得新设置。[同一 Pod 内的容器仍共享网络](https://kubernetes.io/docs/concepts/workloads/pods/#pod-networking)，可以使用 `127.0.0.1` 通信。

## Metadata v1

- 实例查询限定 `cds/app=challenges`。
- Labels 保存 `cds/instance_id`、`cds/user_id`（创建者）、`cds/challenge_id`、`cds/mode`（practice / game / debug）及网络策略使用的 `cds/internet`。比赛实例同时保存 `cds/team_id`、`cds/game_id`；其他实例不写这两个字段。
- Annotations 仅保存 `cds/schema-version=1`、`cds/duration`（秒）、`cds/renew`（已续期次数）。不保存题目、用户、队伍、比赛 DTO 或端口快照。
- 创建时间使用 Kubernetes `creationTimestamp`；到期时间为创建时间加 `duration × (renew + 1)`。端口来自 Pod spec，NodePort 来自 Service spec。
- Service 通过 ownerReference 关联 Pod，并支持孤立 Service 的清理重试。

解析器兼容无版本字段的旧实例，以及旧的队伍 / 比赛 ID `0`。旧实例未记录调试模式，无法可靠恢复该信息，按练习实例处理。旧 annotation 快照不再读取，但不会主动修改已有资源；它们随实例销毁而移除。

缺失或非法的生命周期数据不会猜测默认 TTL：接口显示 `unknown / invalid_metadata`，禁止续期，清理器记录告警并跳过；有效身份仍可手动停止。非法身份不会参与用户接口投影，需运维检查资源。

## 状态协议

`state` 为 `starting`、`running`、`unhealthy`、`succeeded`、`failed`、`stopping` 或 `unknown`，并返回稳定的 `reason_code`、容器就绪数量、`ready`、`expires_at`、续期次数以及 `can_renew` / `can_stop`。

删除时间戳优先表示停止中，Pod phase 决定终态；当前容器错误统一表示可恢复的异常，不触发自动删除。只有所有业务容器运行且就绪、Pod Ready condition 为 True 时才返回 running / ready。未配置 readiness probe 时，这仅表示 Kubernetes 就绪，不承诺题目应用已经通过业务健康检查。

保留旧字段 `status`、`reason`、`renew`、`duration`、`started_at` 供客户端过渡。新客户端不依据 reason 文本作生命周期操作。终态仍可查询、停止，在 TTL 到期时清理；终态不占创建额度，其余状态（含停止中、未知、异常）占额度。列表优先返回非终态，再按创建时间倒序。

## 写入规则

- 续期最多三次，仅在到期前最后十分钟且尚未到期时允许。每次重读资源、身份和 UID，使用 resourceVersion 条件更新；遇到冲突重新校验，避免重复续期覆盖。
- 手动停止使用 UID 前置条件和正常终止宽限期。停止接口返回 `state=stopping` 表示请求已接受，客户端轮询直至实例消失。已消失的 Pod 在底层删除操作中视为成功；HTTP 层无法再次验证其身份时仍返回 404。
- 自动过期清理同时使用 UID / resourceVersion 前置条件，续期赢得并发更新后，旧清理快照不得删除该 Pod。错误状态本身不是清理条件。
- 创建 Service 失败时尝试回滚；清理器对超过一分钟且经实时查询确认没有 Pod 的孤立 Service 重试清理。

创建额度仍通过现有的查询后创建流程控制，不构成跨请求的原子配额。实例列表当前使用 Kubernetes list，不提供 SQL 历史记录或跨资源事务。
