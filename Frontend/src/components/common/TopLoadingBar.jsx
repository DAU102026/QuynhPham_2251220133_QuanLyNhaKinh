import React, { useState, useEffect, useRef } from "react";
import { subscribeApiLoading } from "../../api/client";
import "./TopLoadingBar.css";

export default function TopLoadingBar() {
  const [progress, setProgress] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    const unsubscribe = subscribeApiLoading((isLoading) => {
      if (timerRef.current) clearInterval(timerRef.current);

      if (isLoading) {
        setIsActive(true);
        setProgress((prev) => (prev < 35 ? 35 : prev));

        // Tự động nhích dần lên 90% nhanh chóng, nhạy bén
        timerRef.current = setInterval(() => {
          setProgress((prev) => {
            if (prev >= 90) {
              clearInterval(timerRef.current);
              return 90;
            }
            return prev + Math.floor(Math.random() * 12 + 6);
          });
        }, 70);
      } else {
        // Hoàn tất 100% và ẩn nhanh, giải phóng giao diện lập tức
        setProgress(100);
        setTimeout(() => {
          setIsActive(false);
          setTimeout(() => setProgress(0), 120);
        }, 150);
      }
    });

    return () => {
      unsubscribe();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  return (
    <div
      className={`top-loading-bar-container ${isActive ? "is-active" : ""}`}
      aria-hidden="true"
    >
      <div
        className="top-loading-bar-progress"
        style={{ width: `${progress}%` }}
      >
        <div className="top-loading-bar-glow" />
      </div>
    </div>
  );
}
