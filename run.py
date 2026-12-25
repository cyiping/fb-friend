import socket
import threading
import webbrowser
import uvicorn

HOST = "127.0.0.1"
START_PORT = 8787
MAX_SHIFT = 100


def find_available_port(host: str, start_port: int, max_shift: int = 100) -> int:
    for offset in range(max_shift):
        port = start_port + offset
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind((host, port))
                return port
            except OSError:
                continue
    raise RuntimeError(f"找不到可用連接埠（已嘗試 {start_port}~{start_port + max_shift - 1}）。")


def main() -> None:
    port = find_available_port(HOST, START_PORT, MAX_SHIFT)
    url = f"http://{HOST}:{port}"
    if port != START_PORT:
        print(f"[通知] Port {START_PORT} 已被佔用，自動切換至 {port}")
    print(f"啟動 FB Friend Offline Analyzer v1.1：{url}")
    print("關閉此視窗或按 Ctrl+C 即可停止服務。\n")

    threading.Timer(1.5, webbrowser.open, args=[url]).start()
    uvicorn.run("app:app", host=HOST, port=port, access_log=False)


if __name__ == "__main__":
    main()
