/**
 * Nén và thu nhỏ kích thước hình ảnh phía client (Canvas) trước khi gửi lên API
 * - Giảm kích thước ảnh xuống tối đa 1024x1024 (giữ nguyên tỷ lệ khung hình)
 * - Nén định dạng JPEG với chất lượng 82%
 * - Giảm dung lượng ảnh từ 5-10MB xuống ~80-120KB, tăng tốc độ upload lên 10-20 lần
 */
export async function compressImageClient(file, maxDimension = 1024, quality = 0.82) {
  if (!file || !file.type || !file.type.startsWith("image/")) {
    return file;
  }

  // Bỏ qua GIF động hoặc file SVG
  if (file.type === "image/gif" || file.type === "image/svg+xml") {
    return file;
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        // Nếu ảnh đã nhỏ hơn maxDimension và dung lượng < 350KB, giữ nguyên
        if (width <= maxDimension && height <= maxDimension && file.size < 350 * 1024) {
          resolve(file);
          return;
        }

        if (width > height) {
          if (width > maxDimension) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          }
        } else {
          if (height > maxDimension) {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }
            const cleanName = (file.name || "upload.jpg").replace(/\.[^/.]+$/, ".jpg");
            const compressedFile = new File([blob], cleanName, {
              type: "image/jpeg",
              lastModified: Date.now(),
            });
            resolve(compressedFile);
          },
          "image/jpeg",
          quality
        );
      };
      img.onerror = () => resolve(file);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}
