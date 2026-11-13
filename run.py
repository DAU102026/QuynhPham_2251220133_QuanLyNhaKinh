"""
Script khởi chạy toàn bộ dự án Quản Lý Nhà Kính Thông Minh chỉ với 1 lệnh:
    python run.py

Tùy chọn:
    python run.py               -> Chạy Backend (8020) + Frontend (3000)
    python run.py --with-mcp    -> Chạy thêm MCP Pest Detector Server (giữ tiến trình nền)
    python run.py --mcp-cli     -> Chạy Menu CLI kiểm thử nhanh của mcp_pest_detector
"""

import argparse
import os
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import webbrowser

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(ROOT_DIR, "Backend")
FRONTEND_DIR = os.path.join(ROOT_DIR, "Frontend")
MCP_DIR = os.path.join(BACKEND_DIR, "mcp_pest_detector")

VENV_PYTHON = os.path.join(BACKEND_DIR, ".venv", "Scripts", "python.exe")
if not os.path.exists(VENV_PYTHON):
    VENV_PYTHON = os.path.join(BACKEND_DIR, ".venv", "bin", "python")
if not os.path.exists(VENV_PYTHON):
    VENV_PYTHON = sys.executable

BACKEND_PORT = 8020
FRONTEND_PORT = 3000


def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.8)
        return sock.connect_ex((host, port)) == 0


def free_port(port: int, service_name: str, force: bool = False) -> bool:
    """Tự động kiểm tra và giải phóng cổng bị chiếm bởi Docker container hoặc tiến trình cũ."""
    if not is_port_in_use(port):
        return True

    # 1. Kiểm tra xem cổng có bị chiếm bởi Docker container hay không
    try:
        res = subprocess.run(
            ["docker", "ps", "--filter", f"publish={port}", "--format", "{{.Names}}"],
            capture_output=True,
            text=True,
            timeout=3,
        )
        if res.returncode == 0 and res.stdout.strip():
            container_name = res.stdout.strip().split("\n")[0]
            print(f"\n⚠️  Cổng {port} ({service_name}) đang được sử dụng bởi Docker container '{container_name}'.")
            if not force:
                print(f"   👉 Nếu muốn sử dụng bản Docker đang chạy: hãy mở trình duyệt vào http://localhost:3000")
                choice = input(f"   👉 Bạn có muốn DỪNG container '{container_name}' để chạy mã nguồn trực tiếp? (y/n) [y]: ").strip().lower()
                if choice and choice not in ["y", "yes"]:
                    print("   ❌ Đã hủy khởi động. Tiến trình cũ vẫn đang chạy.")
                    return False

            print(f"⏳ Đang dừng Docker container '{container_name}'...")
            subprocess.run(["docker", "stop", container_name], capture_output=True, timeout=12)
            time.sleep(1.5)
            if not is_port_in_use(port):
                print(f"✅ Đã giải phóng cổng {port} thành công.")
                return True
    except Exception:
        pass

    # 2. Kiểm tra tiến trình Windows thông thường chiếm cổng
    if os.name == "nt":
        try:
            res = subprocess.run(
                ["netstat", "-ano", "-p", "tcp"],
                capture_output=True,
                text=True,
                timeout=3,
            )
            for line in res.stdout.splitlines():
                if f":{port} " in line and "LISTENING" in line:
                    parts = line.strip().split()
                    pid = parts[-1]
                    print(f"\n⚠️  Cổng {port} ({service_name}) đang bị chiếm bởi tiến trình Windows (PID: {pid}).")
                    if not force:
                        choice = input(f"   👉 Bạn có muốn TẮT tiến trình PID {pid} để chạy lại? (y/n) [y]: ").strip().lower()
                        if choice and choice not in ["y", "yes"]:
                            print("   ❌ Đã hủy khởi động.")
                            return False

                    print(f"⏳ Đang tắt tiến trình PID {pid}...")
                    subprocess.run(["taskkill", "/F", "/T", "/PID", pid], capture_output=True)
                    time.sleep(1)
                    if not is_port_in_use(port):
                        print(f"✅ Đã giải phóng cổng {port} thành công.")
                        return True
        except Exception:
            pass

    if is_port_in_use(port):
        print(f"❌ Cổng {port} ({service_name}) vẫn đang bận. Vui lòng tắt thủ công.")
        return False
    return True


def stream_output(proc: subprocess.Popen, prefix: str) -> None:
    if not proc.stdout:
        return
    try:
        for raw_line in iter(proc.stdout.readline, ""):
            if not raw_line:
                break
            line = raw_line.rstrip("\r\n")
            if line:
                print(f"[{prefix}] {line}", flush=True)
    except Exception:
        pass


def terminate_process_tree(proc: subprocess.Popen, name: str) -> None:
    if not proc or proc.poll() is not None:
        return
    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            proc.terminate()
            proc.wait(timeout=5)
        print(f"🛑 Đã dừng {name} (PID {proc.pid})")
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def run_mcp_cli() -> int:
    cli_path = os.path.join(MCP_DIR, "cli.py")
    if not os.path.exists(cli_path):
        print(f"❌ Không tìm thấy file: {cli_path}")
        return 1
    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    return subprocess.call([VENV_PYTHON, cli_path], cwd=MCP_DIR, env=env)


def run_seed_data() -> int:
    seed_path = os.path.join(BACKEND_DIR, "seed_data.py")
    if not os.path.exists(seed_path):
        print(f"❌ Không tìm thấy file: {seed_path}")
        return 1
    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    return subprocess.call([VENV_PYTHON, seed_path], cwd=BACKEND_DIR, env=env)


def main() -> int:
    parser = argparse.ArgumentParser(description="Khởi chạy dự án Quản Lý Nhà Kính (Backend + Frontend + AI)")
    parser.add_argument("--seed", action="store_true", help="Nạp toàn bộ dữ liệu mẫu (Seed Data) chuẩn vào MongoDB")
    parser.add_argument("--with-mcp", action="store_true", help="Chạy kèm MCP Pest Detector Server ở chế độ nền")
    parser.add_argument("--mcp-cli", action="store_true", help="Mở Menu CLI kiểm thử mcp_pest_detector")
    parser.add_argument("--force", "-f", action="store_true", help="Tự động giải phóng cổng 8020/3000 nếu đang bị chiếm")
    parser.add_argument("--no-browser", action="store_true", help="Không tự động mở trình duyệt")
    args = parser.parse_args()

    if args.seed:
        return run_seed_data()

    if args.mcp_cli:
        return run_mcp_cli()

    npm_cmd = shutil.which("npm.cmd") or shutil.which("npm")
    if not npm_cmd:
        print("❌ Không tìm thấy 'npm'. Vui lòng cài đặt Node.js trước.")
        return 1

    if not free_port(BACKEND_PORT, "Backend", force=args.force):
        return 1

    if not free_port(FRONTEND_PORT, "Frontend", force=args.force):
        return 1

    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"

    processes = []
    threads = []

    print("=" * 64)
    print("  🌱 KHỞI CHẠY DỰ ÁN QUẢN LÝ NHÀ KÍNH THÔNG MINH")
    print("=" * 64)
    print(f"• Python (.venv): {VENV_PYTHON}")
    print(f"• Backend ASGI  : http://localhost:{BACKEND_PORT}")
    print(f"• Frontend Vite : http://localhost:{FRONTEND_PORT}")
    if args.with_mcp:
        print("• MCP AI Server : mcp_pest_detector/src/server.py (stdio)")
    print("• Nhấn Ctrl + C để dừng toàn bộ dự án.")
    print("=" * 64)

    try:
        # 1. Khởi chạy Backend (Uvicorn ASGI + Socket.IO + CareScheduler)
        backend_proc = subprocess.Popen(
            [VENV_PYTHON, "start_server.py"],
            cwd=BACKEND_DIR,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        processes.append(("Backend", backend_proc))

        # 2. Khởi chạy Frontend (Vite dev server trên cổng 3000)
        frontend_proc = subprocess.Popen(
            [npm_cmd, "run", "dev"],
            cwd=FRONTEND_DIR,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        processes.append(("Frontend", frontend_proc))

        # 3. Tùy chọn chạy kèm MCP Pest Detector Server
        if args.with_mcp:
            mcp_server_path = os.path.join(MCP_DIR, "src", "server.py")
            mcp_proc = subprocess.Popen(
                [VENV_PYTHON, mcp_server_path],
                cwd=MCP_DIR,
                env=env,
                stdin=subprocess.PIPE,  # Giữ stdio mở để FastMCP không thoát do EOF
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                bufsize=1,
            )
            processes.append(("MCP-AI", mcp_proc))

        for label, proc in processes:
            t = threading.Thread(target=stream_output, args=(proc, label), daemon=True)
            t.start()
            threads.append(t)

        # Đợi server mở cổng rồi tự mở trình duyệt nếu được bật
        if not args.no_browser:
            def open_browser_when_ready():
                for _ in range(30):
                    if is_port_in_use(FRONTEND_PORT) and is_port_in_use(BACKEND_PORT):
                        webbrowser.open(f"http://localhost:{FRONTEND_PORT}/login")
                        return
                    time.sleep(0.5)

            threading.Thread(target=open_browser_when_ready, daemon=True).start()

        # Theo dõi vòng đời tiến trình
        while True:
            for label, proc in processes:
                code = proc.poll()
                if code is not None:
                    print(f"\n⚠️ Tiến trình {label} đã dừng với mã thoát {code}. Đang tắt các dịch vụ còn lại...")
                    return code
            time.sleep(0.5)

    except KeyboardInterrupt:
        print("\n⏹️ Đang nhận lệnh dừng (Ctrl + C)...")
        return 0
    finally:
        for label, proc in reversed(processes):
            terminate_process_tree(proc, label)


if __name__ == "__main__":
    if os.name == "nt":
        signal.signal(signal.SIGINT, signal.default_int_handler)
    sys.exit(main())
