// Web Serial 封装：连接 / 断开 / 节流发送 "r,g,b\n"
// 协议与参考代码一致，Arduino 端 9600 波特率按 "r,g,b\n" 解析即可。

const SEND_INTERVAL = 120;

let port = null;
let writer = null;
let isConnected = false;
let writing = false;

let cur = { r: 255, g: 0, b: 0 };
let sent = { r: -1, g: -1, b: -1 };

let lastSendTime = 0;
let sendTimer = null;
let stateListener = null;

export function isSupported() {
  return 'serial' in navigator;
}

export function onState(cb) {
  stateListener = cb;
}

function emit(state, message) {
  stateListener?.({ connected: isConnected, state, message });
}

if (isSupported()) {
  navigator.serial.addEventListener('disconnect', () => {
    if (isConnected) disconnect();
  });
}

export async function connect() {
  if (!isSupported()) throw new Error('此浏览器不支持 Web Serial，请使用 Chrome / Edge');
  if (isConnected) return;

  port = await navigator.serial.requestPort();
  await port.open({ baudRate: 9600 });
  writer = port.writable.getWriter();
  isConnected = true;

  emit('connecting', '已连接，等待 Arduino 重启…');
  await new Promise((r) => setTimeout(r, 2000)); // 打开串口会复位 Arduino
  emit('ready', '已连接');

  sent = { r: -1, g: -1, b: -1 };
  requestSend();
}

export async function disconnect() {
  isConnected = false;
  if (sendTimer) { clearTimeout(sendTimer); sendTimer = null; }
  try { if (writer) { writer.releaseLock(); writer = null; } } catch { /* ignore */ }
  try { if (port) { await port.close(); port = null; } } catch { /* ignore */ }
  sent = { r: -1, g: -1, b: -1 };
  emit('disconnected', '未连接');
}

export function setColor(r, g, b) {
  cur = { r: Math.round(r), g: Math.round(g), b: Math.round(b) };
  requestSend();
}

function requestSend() {
  if (!isConnected || !writer || writing) return;
  if (cur.r === sent.r && cur.g === sent.g && cur.b === sent.b) return;

  const wait = Math.max(0, SEND_INTERVAL - (Date.now() - lastSendTime));
  if (wait === 0) {
    send();
  } else if (!sendTimer) {
    sendTimer = setTimeout(() => { sendTimer = null; requestSend(); }, wait);
  }
}

async function send() {
  if (!writer) return;
  writing = true;
  lastSendTime = Date.now();
  try {
    const payload = `${cur.r},${cur.g},${cur.b}\n`;
    await writer.write(new TextEncoder().encode(payload));
    sent = { ...cur };
  } catch (err) {
    console.error('LED 写入失败', err);
  } finally {
    writing = false;
    if (cur.r !== sent.r || cur.g !== sent.g || cur.b !== sent.b) requestSend();
  }
}