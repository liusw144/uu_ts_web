/**
 * 启动前预处理：修复 Windows 控制台中文日志乱码。
 *
 * 背景：pino 始终以 UTF-8 输出日志，而 Windows 的 CMD / PowerShell
 * 默认代码页是 GBK(936)。终端按 GBK 解码 UTF-8 字节，就会出现
 * 「应用已启动」→「搴旂敤宸插惎鍔」这种 mojibake。
 *
 * 这里在启动时把当前控制台代码页切到 UTF-8(65001)。
 * 非 Windows 平台（Linux/macOS 终端本就是 UTF-8）直接跳过，保证跨平台。
 *
 * 用法：在 package.json 的脚本前加 `node scripts/utf8.js &&`
 */
import { execSync } from 'node:child_process';

if (process.platform === 'win32') {
  try {
    // >nul 屏蔽 chcp 自身的回显，stdio: 'ignore' 进一步保证不污染日志
    execSync('chcp 65001 >nul', { stdio: 'ignore' });
  } catch {
    // 某些无控制台的环境（如部分 CI / 服务）执行会失败，忽略即可，
    // 因为那时输出通常被重定向到文件，不经过控制台代码页解码。
  }
}
