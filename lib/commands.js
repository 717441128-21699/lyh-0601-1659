const fs = require("fs");
const path = require("path");
const chalk = {
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  gray: (s) => `\x1b[90m${s}\x1b[0m`,
};
const store = require("./store");

function init(args) {
  const cwd = process.cwd();
  const dir = path.join(cwd, store.TEAMSYNC_DIR);
  if (fs.existsSync(dir)) {
    console.log(chalk.yellow("已存在 .teamsync 目录，跳过初始化"));
    return;
  }
  fs.mkdirSync(dir, { recursive: true });

  const parsed = parseFlags(args, ["user", "shared"]);
  const userName = parsed.flags.user || require("os").userInfo().username;
  const sharedDir = parsed.flags.shared || "";

  const config = {
    userName,
    sharedDir,
    created: new Date().toISOString(),
  };
  store.saveConfig(cwd, config);
  store.saveTasks(cwd, []);

  console.log(chalk.green("✔ 已初始化 .teamsync 目录"));
  console.log(`  用户名：${chalk.cyan(userName)}`);
  if (sharedDir) {
    console.log(`  共享目录：${chalk.cyan(sharedDir)}`);
  } else {
    console.log(chalk.dim("  提示：使用 --shared <路径> 设置共享目录，或稍后手动编辑 .teamsync/config.json"));
  }
}

function add(args) {
  const root = store.requireInit();
  const parsed = parseFlags(args, ["assignee", "due", "project"]);
  const title = parsed.positional.join(" ").trim();
  if (!title) {
    console.error(chalk.red("错误：请提供任务标题，如 teamsync add 实现登录接口"));
    process.exit(1);
  }

  const config = store.loadConfig(root);
  const tasks = store.loadTasks(root);
  const id = store.nextId(root);
  const now = new Date().toISOString();

  const task = {
    id,
    title,
    assignee: parsed.flags.assignee || config.userName,
    dueDate: parsed.flags.due || "",
    project: parsed.flags.project || "",
    status: "todo",
    blockedReason: "",
    createdAt: now,
    updatedAt: now,
    completedAt: "",
  };

  tasks.push(task);
  store.saveTasks(root, tasks);

  console.log(chalk.green(`✔ 已添加任务 ${chalk.bold(id)}`));
  printTask(task);
}

function done(args) {
  const root = store.requireInit();
  const parsed = parseFlags(args, []);
  const id = parsed.positional[0];
  if (!id) {
    console.error(chalk.red("错误：请提供任务 ID，如 teamsync done TS-001"));
    process.exit(1);
  }

  const tasks = store.loadTasks(root);
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    console.error(chalk.red(`错误：未找到任务 ${id}`));
    process.exit(1);
  }
  if (task.status === "done") {
    console.log(chalk.yellow(`任务 ${id} 已是完成状态`));
    return;
  }

  const now = new Date().toISOString();
  task.status = "done";
  task.updatedAt = now;
  task.completedAt = now;
  task.blockedReason = "";
  store.saveTasks(root, tasks);

  console.log(chalk.green(`✔ 任务 ${chalk.bold(id)} 已标记完成 🎉`));
}

function block(args) {
  const root = store.requireInit();
  const parsed = parseFlags(args, ["reason"]);
  const id = parsed.positional[0];
  if (!id) {
    console.error(chalk.red("错误：请提供任务 ID，如 teamsync block TS-001 --reason 等待接口文档"));
    process.exit(1);
  }

  const tasks = store.loadTasks(root);
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    console.error(chalk.red(`错误：未找到任务 ${id}`));
    process.exit(1);
  }
  if (task.status === "done") {
    console.error(chalk.red(`错误：任务 ${id} 已完成，无法标记阻塞`));
    process.exit(1);
  }

  const reason = parsed.flags.reason || "";
  const now = new Date().toISOString();
  task.status = "blocked";
  task.blockedReason = reason;
  task.updatedAt = now;
  store.saveTasks(root, tasks);

  console.log(chalk.yellow(`⚠ 任务 ${chalk.bold(id)} 已标记阻塞`));
  if (reason) console.log(`  原因：${reason}`);
}

function sync(args) {
  const root = store.requireInit();
  const config = store.loadConfig(root);
  const parsed = parseFlags(args, []);
  const action = parsed.positional[0] || "both";

  if (!config.sharedDir) {
    console.error(chalk.red("错误：未配置共享目录。请在 .teamsync/config.json 中设置 sharedDir，或重新 teamsync init --shared <路径>"));
    process.exit(1);
  }
  if (!fs.existsSync(config.sharedDir)) {
    fs.mkdirSync(config.sharedDir, { recursive: true });
  }

  let pushed = 0;
  let pulled = 0;

  if (action === "push" || action === "both") {
    const tasks = store.loadTasks(root);
    store.saveSharedUser(config.sharedDir, config.userName, tasks);
    pushed = tasks.length;
    console.log(chalk.green(`✔ 已推送 ${pushed} 条任务到共享空间`));
  }

  if (action === "pull" || action === "both") {
    const shared = store.loadSharedTasks(config.sharedDir);
    const others = Object.entries(shared).filter(([u]) => u !== config.userName);
    if (others.length === 0) {
      console.log(chalk.dim("暂无其他成员的更新"));
    } else {
      console.log(chalk.cyan(`📋 其他成员更新（${others.length} 人）：`));
      for (const [user, tasks] of others) {
        console.log();
        console.log(chalk.bold(`  [${user}] — ${tasks.length} 条任务`));
        const recent = tasks.filter((t) => {
          const updated = new Date(t.updatedAt);
          const diff = Date.now() - updated.getTime();
          return diff < 24 * 60 * 60 * 1000;
        });
        if (recent.length > 0) {
          for (const t of recent) printTask(t, "    ");
        } else {
          console.log(chalk.dim("    近 24 小时无更新"));
        }
        pulled += tasks.length;
      }
    }
  }
}

function report(args) {
  const root = store.requireInit();
  const config = store.loadConfig(root);
  const parsed = parseFlags(args, ["project", "stale", "export"]);
  const mineOnly = parsed.flags.mine === true;
  const projectFilter = parsed.flags.project || "";
  const staleDays = parsed.flags.stale ? parseInt(parsed.flags.stale, 10) : 0;
  const exportPath = parsed.flags.export || "";

  let tasks = store.loadTasks(root);

  const shared = config.sharedDir && fs.existsSync(config.sharedDir)
    ? store.loadSharedTasks(config.sharedDir)
    : {};
  const allTasks = [...tasks];
  for (const [user, userTasks] of Object.entries(shared)) {
    if (user === config.userName) continue;
    for (const t of userTasks) {
      allTasks.push({ ...t, _remote: user });
    }
  }

  let filtered = allTasks;
  if (mineOnly) {
    filtered = filtered.filter((t) => t.assignee === config.userName);
  }
  if (projectFilter) {
    filtered = filtered.filter((t) => t.project === projectFilter);
  }

  const today = new Date().toISOString().slice(0, 10);
  const todo = filtered.filter((t) => t.status === "todo");
  const inProgress = filtered.filter((t) => t.status === "in-progress");
  const blocked = filtered.filter((t) => t.status === "blocked");
  const doneToday = filtered.filter(
    (t) => t.status === "done" && t.completedAt && t.completedAt.slice(0, 10) === today
  );

  const lines = [];
  lines.push(`# 每日站会摘要 — ${today}`);
  lines.push("");

  const userName = mineOnly ? config.userName : "全队";
  lines.push(`## ${userName} 任务概览`);
  lines.push("");
  lines.push(`- 🔲 待办：${todo.length}`);
  lines.push(`- 🔄 进行中：${inProgress.length}`);
  lines.push(`- 🚫 阻塞：${blocked.length}`);
  lines.push(`- ✅ 今日完成：${doneToday.length}`);
  lines.push("");

  if (doneToday.length > 0) {
    lines.push("## ✅ 今日完成");
    lines.push("");
    for (const t of doneToday) lines.push(`- [${t.id}] ${t.title} — @${t.assignee}`);
    lines.push("");
  }

  if (blocked.length > 0) {
    lines.push("## 🚫 阻塞任务");
    lines.push("");
    for (const t of blocked) {
      let line = `- [${t.id}] ${t.title} — @${t.assignee}`;
      if (t.blockedReason) line += `（原因：${t.blockedReason}）`;
      lines.push(line);
    }
    lines.push("");
  }

  if (inProgress.length > 0) {
    lines.push("## 🔄 进行中");
    lines.push("");
    for (const t of inProgress) {
      let line = `- [${t.id}] ${t.title} — @${t.assignee}`;
      if (t.dueDate) line += `（截止：${t.dueDate}）`;
      lines.push(line);
    }
    lines.push("");
  }

  if (todo.length > 0) {
    lines.push("## 🔲 待办");
    lines.push("");
    for (const t of todo) {
      let line = `- [${t.id}] ${t.title} — @${t.assignee}`;
      if (t.dueDate) line += `（截止：${t.dueDate}）`;
      lines.push(line);
    }
    lines.push("");
  }

  if (staleDays > 0) {
    const threshold = Date.now() - staleDays * 24 * 60 * 60 * 1000;
    const staleTasks = filtered.filter(
      (t) => t.status !== "done" && new Date(t.updatedAt).getTime() < threshold
    );
    if (staleTasks.length > 0) {
      lines.push(`## ⏰ 超过 ${staleDays} 天未更新`);
      lines.push("");
      for (const t of staleTasks) {
        const daysSince = Math.floor(
          (Date.now() - new Date(t.updatedAt).getTime()) / (24 * 60 * 60 * 1000)
        );
        lines.push(`- [${t.id}] ${t.title} — @${t.assignee}（${daysSince} 天未动）`);
      }
      lines.push("");
    } else {
      lines.push(`## ⏰ 超过 ${staleDays} 天未更新`);
      lines.push("");
      lines.push("无长期未动任务，团队状态良好 👍");
      lines.push("");
    }
  }

  const md = lines.join("\n");

  if (exportPath) {
    const outPath = path.resolve(exportPath);
    fs.writeFileSync(outPath, md, "utf-8");
    console.log(chalk.green(`✔ 报告已导出到 ${outPath}`));
  } else {
    console.log(md);
  }
}

function printTask(task, indent) {
  const pad = indent || "  ";
  const statusIcon = { todo: "🔲", "in-progress": "🔄", done: "✅", blocked: "🚫" }[task.status] || "❓";
  console.log(`${pad}${statusIcon} ${chalk.bold(task.id)} ${task.title}`);
  console.log(`${pad}  负责人：${task.assignee}${task.project ? "  项目：" + task.project : ""}${task.dueDate ? "  截止：" + task.dueDate : ""}`);
  if (task.blockedReason) console.log(`${pad}  阻塞原因：${chalk.red(task.blockedReason)}`);
}

function parseFlags(args, flagNames) {
  const positional = [];
  const flags = { mine: false };
  let i = 0;
  while (i < args.length) {
    const a = args[i];
    if (a === "--mine") {
      flags.mine = true;
      i++;
    } else if (a.startsWith("--") && flagNames.includes(a.slice(2))) {
      const key = a.slice(2);
      if (i + 1 < args.length && !args[i + 1].startsWith("--")) {
        flags[key] = args[i + 1];
        i += 2;
      } else {
        flags[key] = true;
        i++;
      }
    } else {
      positional.push(a);
      i++;
    }
  }
  return { positional, flags };
}

module.exports = { init, add, done, block, sync, report };
