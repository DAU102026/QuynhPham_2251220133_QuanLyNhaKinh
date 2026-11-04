import json
import time
import datetime
from django.http import StreamingHttpResponse
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny

def sse_event_stream():
    """
    Tạo dòng dữ liệu Server-Sent Events (SSE) tương thích realtime.js của Node.js
    """
    # Gửi sự kiện ban đầu
    initial_payload = {
        "event": "connected",
        "message": "Connected to Greenhouse Realtime SSE (Django Python Engine)",
        "timestamp": datetime.datetime.utcnow().isoformat()
    }
    yield f"data: {json.dumps(initial_payload)}\n\n"

    # Định kỳ gửi heartbeat giữ kết nối mở
    while True:
        time.sleep(25)
        yield ": keepalive\n\n"

@api_view(['GET'])
@permission_classes([AllowAny])
def realtime_events_endpoint(request):
    """
    Endpoint SSE: GET /api/realtime/events
    """
    response = StreamingHttpResponse(
        sse_event_stream(),
        content_type="text/event-stream"
    )
    response['Cache-Control'] = 'no-cache'
    response['X-Accel-Buffering'] = 'no'
    return response
