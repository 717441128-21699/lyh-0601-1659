const fs = require("fs");
const path = require("path");

const TEAMSYNC_DIR = ".teamsync";
const TASKS_FILE = "tasks.json";
const CONFIG_FILE = "config.json";
const COUNTER_FILE = "counter.json";

function stripBOM(str) {
  if (str.charCodeAt(0) === 0xfeff) return str.slice(1);
  return str;
}

function readJSON(filePath) {
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(stripBOM(raw));
}

function findProjectRoot(startDir) {
  let dir = startDir || process.cwd();
  while (dir !== path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, TEAMSYNC_DIR))) return dir;
    dir = path.dirname(dir);
  }
  const cwd = startDir || process.cwd();
  if (fs.existsSync(path.join(cwd, TEAMSYNC_DIR))) return cwd;
  return null;
}

function getTeamsyncDir(projectRoot) {
  return path.join(projectRoot, TEAMSYNC_DIR);
}

function loadTasks(projectRoot) {
  const file = path.join(getTeamsyncDir(projectRoot), TASKS_FILE);
  if (!fs.existsSync(file)) return [];
  return readJSON(file);
}

function saveTasks(projectRoot, tasks) {
  const dir = getTeamsyncDir(projectRoot);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, TASKS_FILE);
  fs.writeFileSync(file, JSON.stringify(tasks, null, 2), "utf-8");
}

function loadConfig(projectRoot) {
  const file = path.join(getTeamsyncDir(projectRoot), CONFIG_FILE);
  if (!fs.existsSync(file)) return null;
  return readJSON(file);
}

function saveConfig(projectRoot, config) {
  const dir = getTeamsyncDir(projectRoot);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, CONFIG_FILE);
  fs.writeFileSync(file, JSON.stringify(config, null, 2), "utf-8");
}

function nextId(projectRoot) {
  const dir = getTeamsyncDir(projectRoot);
  const file = path.join(dir, COUNTER_FILE);
  let counter = 1;
  if (fs.existsSync(file)) {
    counter = readJSON(file).lastId + 1;
  }
  fs.writeFileSync(file, JSON.stringify({ lastId: counter }), "utf-8");
  return "TS-" + String(counter).padStart(3, "0");
}

function loadSharedTasks(sharedDir) {
  if (!sharedDir || !fs.existsSync(sharedDir)) return {};
  const result = {};
  const files = fs.readdirSync(sharedDir).filter((f) => f.endsWith(".json"));
  for (const f of files) {
    const user = f.replace(".json", "");
    result[user] = readJSON(path.join(sharedDir, f));
  }
  return result;
}

function saveSharedUser(sharedDir, userName, tasks) {
  if (!fs.existsSync(sharedDir)) fs.mkdirSync(sharedDir, { recursive: true });
  const file = path.join(sharedDir, userName + ".json");
  fs.writeFileSync(file, JSON.stringify(tasks, null, 2), "utf-8");
}

function requireInit() {
  const root = findProjectRoot();
  if (!root) {
    console.error("错误：未找到 .teamsync 目录。请先运行 teamsync init");
    process.exit(1);
  }
  return root;
}

module.exports = {
  findProjectRoot,
  getTeamsyncDir,
  loadTasks,
  saveTasks,
  loadConfig,
  saveConfig,
  nextId,
  loadSharedTasks,
  saveSharedUser,
  requireInit,
  TEAMSYNC_DIR,
};
