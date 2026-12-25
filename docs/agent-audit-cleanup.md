# 代理邮件审计与历史数据清理

## 数据边界

确认单的 `AgentOperation.payloadJson` 保存可执行的邮件。代理确认后重试时，发送流程需要从这里取得原正文和附件。确认界面使用 `summaryJson` 展示摘要。清理只处理指定事件的 `AuditLog.metadataJson` 和 `errorSummary`，保留确认单、邮件、附件和审计记录本身。不要把确认载荷或整份摘要复制到审计、工单或排障日志。

事件范围和元数据白名单以 [agent-audit-metadata.ts](../apps/api/src/shared/agent-audit-metadata.ts) 为准。审计行仍通过 `action`、`targetType`、`targetId`、`accountId`、操作者和状态等列关联操作。下表列出元数据允许出现的字段，实际写入取决于事件和有效输入。

| 事件 | 允许的元数据 |
| --- | --- |
| 下列全部事件 | `agentAppId`、`credentialId`（仅标识符）、`type` |
| `user.agentOperation` 或 `admin.agentOperation` 后接 `.confirmDelete`、`.confirmBatch`、`.confirmAttachmentDownload` | 仅上面的公共字段 |
| 同一前缀后接 `.confirmSend`、`.confirmReply` | 公共字段和下述邮件字段。新确认记录从摘要只取 `to`、`attachmentCount`、`attachmentTotalBytes`，另加 `agentAppId`、`type` |
| `agent.send`、`agent.reply`、`mcp.send_message`、`mcp.reply_message` 后接 `.pending`、`.success`、`.partial`、`.failure` | 公共字段和下述邮件字段 |

- 邮件字段包括 `confirmationStatus`（`pending`、`confirmed`、`not_required`）、`sourceEmailId`、`sourceAccountId`、`sentMessageId`、`messageId`、`to`、`attachmentCount` 和 `attachmentTotalBytes`。
- `to` 只保留校验通过的地址，去掉显示名，整串最长 1024 字符。附件数量和总字节数必须是非负安全整数。旧记录缺少有效统计时可从附件数组的 `size` 汇总，无法可靠汇总时省略统计。损坏的元数据 JSON 按空对象处理。
- 不保留主题、正文、抄送、密送、附件明细、文件名、Base64、二进制内容、整个 `payload` 或 `sendResult`。写入、管理员读取和历史清理共用错误摘要规则。匹配事件的非空 `errorSummary` 仅显示固定结果，防止旧 SMTP 诊断泄露密送地址。其他事件不变。

## 历史 SQLite 数据处理

以下为维护窗口操作说明。**先部署写入和读取修复，再清理数据。** 读取过滤可保护旧记录的接口响应，磁盘上的历史内容仍需单独处理。

1. 更新所有写入实例和两个管理接口，确认旧版本实例已退出。用管理员账号抽查清理前的历史记录，按下节核对两个响应字段。若仍返回原始载荷，先修复部署。
2. 以运行服务的配置核对 `DATABASE_URL`、实际挂载卷和 SQLite 文件的绝对路径。相对路径要按应用的 Prisma 配置解析。核对文件已存在、数据库表、记录数量和已知操作 ID，防止误连空库或其他环境。暂停写入任务，留出备份和维护空间。以下命令从项目根目录运行，使用同一个已核实的数据库路径。
3. 在受限、加密且不受版本控制的目录准备唯一的备份路径。使用 SQLite 在线备份机制取得一致快照，避免仅复制活跃的主库文件而漏掉 WAL。以下示例中的路径须先替换为实际路径。备份校验应返回 `ok`，并在隔离环境确认可恢复后再继续。

   ```sh
   umask 077
   db='/实际绝对路径/邮件库.db'
   backup='/受限备份目录/清理前唯一快照.db'
   export DATABASE_URL="file:$db"
   test -f "$db" && test ! -e "$backup" &&
     sqlite3 -readonly "$db" ".backup '$backup'" &&
     sqlite3 -readonly "$backup" 'PRAGMA integrity_check;'
   ```

4. 先用项目已有的 `tsx` 预演。记录目标库、版本、扫描行数、待改行数、错误摘要待清理行数（`sanitizedErrors`）和元数据清理前后字节数。仅修改错误摘要的行也计入待改行数。核对事件范围、异常记录和预计缩减量，确认与抽样一致。若统计异常、库路径不符或命令失败，停止操作并排查。

   ```sh
   ./node_modules/.bin/tsx scripts/sanitize-agent-audit.ts
   ```

5. 仅在备份和预演核对完成后显式写入，保存汇总统计。不要保存原始元数据。

   ```sh
   ./node_modules/.bin/tsx scripts/sanitize-agent-audit.ts --apply
   ```

6. 再次运行第 4 步的无参数预演，要求待改行数为 **0**。核对清理前后审计行数一致、元数据字节数符合预期。完成下列抽查后恢复写入。重复预演仍有变更时，检查旧实例、并发写入和脚本错误。

## 抽查与验收

用已知确认单 ID 在清理前后各查一次。下面的 SQLite 查询只输出事件、元数据字节数和键名。将占位符替换为核实过的 ID，另用选定的投递日志 ID 抽查成功、部分成功和失败事件。损坏 JSON 在清理后应成为有效对象。

```sql
SELECT id, action, length(CAST(metadataJson AS BLOB)) AS bytes,
       CASE WHEN json_valid(metadataJson)
            THEN (SELECT group_concat(j.key) FROM json_each(metadataJson) AS j)
            ELSE 'invalid JSON' END AS fields
FROM AuditLog
WHERE targetType = 'agentOperation' AND targetId = '已核实的确认单ID';
```

用管理员账号分别访问以下接口，按记录 ID 与数据库比对。全局列表检查用户及管理员确认记录，代理列表检查对应代理的投递记录。清理前后都要验证 `JSON.parse(log.metadataJson)` 与 `log.metadata` 深度相等、键名符合白名单、值只含必要标识和统计。清理后数据库中的 JSON 也应与响应对象一致。另准备一条仅在错误摘要含模拟密送地址的旧投递记录，确认清理前两个接口都已隐藏原文，清理后存储值也只含固定摘要。仅在受控环境中核对地址，避免导出整份响应。

- `GET /api/admin/audit` 可用 `action`、`targetType`、`accountId` 过滤，按 `nextCursor` 翻页。
- `GET /api/admin/agents/:id/audit` 使用代理应用 ID，必要时加 `?limit=100`。

### 带附件确认回归

在隔离测试环境使用临时 SQLite 库和模拟 SMTP，移除生产数据库连接配置。运行以下定向测试。

```sh
npm test -- tests/agent-audit-metadata.test.ts tests/agent-operation-audit.test.ts tests/agent-delivery.test.ts
```

分别用 32 字节和 1 MiB 的单个附件走待确认、用户或管理员确认、代理重试投递流程。保持其他输入一致，检查模拟 SMTP 收到完整正文与附件，两个审计接口及数据库均无测试正文、附件编码或二进制标记。按相同事件比较 `metadataJson` 的 UTF-8 字节数，排除响应包装和审计行其他列。用隔离库中的旧载荷样本验证清理前后字节数和二次预演结果。

| 检查项 | 测试预期 | 本次实测 |
| --- | --- | --- |
| 32 字节附件 | 数量 1，总大小 32，单条元数据小于 1024 字节 | 未运行 |
| 1 MiB 附件 | 数量 1，总大小 1048576，单条元数据小于 1024 字节 | 未运行 |
| 两组对应事件 | 元数据大小差小于 64 字节，字段符合白名单 | 未运行 |
| 历史样本 | 去除载荷，复查待改行数为 0 | 未运行，清理前后字节数未测 |

本次自检档位为 `none`，未执行测试或数据库操作。表中阈值只适用于上述固定样本。后续实测应记录版本、日期、各事件字节数、差值、字段检查和清理统计。

## 失败恢复与残留数据

- 写入中断后先保持停写，检查数据库完整性并重新预演，确认剩余范围。需要回滚时关闭全部连接，隔离现有主库及配套 WAL、SHM，在独立路径恢复并校验备份，避免混用不同快照的文件。切回前核对权限、行数和备份后的新增数据。恢复会带回敏感元数据，保持读写修复在线并重新安排清理。
- 更新记录后，空闲页、WAL、快照和备份可能仍含旧内容。维护窗口内排空长读事务，核对磁盘余量和锁状态，按需执行 `VACUUM` 重建主库。在 WAL 模式下使用 `PRAGMA wal_checkpoint(TRUNCATE);` 并检查未被占用，重建后再次检查 WAL 和数据库完整性。不要手工删除活动 WAL 或 SHM。文件大小变化不能证明物理介质上的旧内容已擦除。
- 将备份、隔离副本及相关快照按原邮件同级保护，限定恢复人员和保留期限。验收并结束回滚窗口后，按保留策略销毁到期副本及其密钥，记录销毁时间、范围和责任人。
