(function () {
    var video = document.getElementById("sourceVideo");
    var canvas = document.getElementById("edgeCanvas");
    var status = document.getElementById("status");
    var meta = document.getElementById("meta");
    var picker = document.getElementById("videoFile");
    var videoList = document.getElementById("videoList");
    var clearAllBtn = document.getElementById("clearAllBtn");
    var edgeMethod = document.getElementById("edgeMethod");
    var thresholdRange = document.getElementById("thresholdRange");
    var thresholdValue = document.getElementById("thresholdValue");
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    var rafId = null;
    var activeIndex = -1;
    var playlist = [];

    function setCanvasSizeFromVideo() {
        if (!video.videoWidth || !video.videoHeight) {
            return;
        }

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
    }

    function getGrayAt(gray, x, y, w) {
        return gray[y * w + x];
    }

    function computeMagnitude(gray, x, y, w, method) {
        var c = getGrayAt(gray, x, y, w);
        var n = getGrayAt(gray, x, y - 1, w);
        var s = getGrayAt(gray, x, y + 1, w);
        var e = getGrayAt(gray, x + 1, y, w);
        var west = getGrayAt(gray, x - 1, y, w);
        var ne = getGrayAt(gray, x + 1, y - 1, w);
        var nw = getGrayAt(gray, x - 1, y - 1, w);
        var se = getGrayAt(gray, x + 1, y + 1, w);
        var sw = getGrayAt(gray, x - 1, y + 1, w);

        if (method === "sobel") {
            var gxSobel = -nw - 2 * west - sw + ne + 2 * e + se;
            var gySobel = -nw - 2 * n - ne + sw + 2 * s + se;
            return Math.sqrt(gxSobel * gxSobel + gySobel * gySobel);
        }

        if (method === "prewitt") {
            var gxPrewitt = -nw - west - sw + ne + e + se;
            var gyPrewitt = -nw - n - ne + sw + s + se;
            return Math.sqrt(gxPrewitt * gxPrewitt + gyPrewitt * gyPrewitt);
        }

        if (method === "laplacian") {
            return Math.abs(4 * c - n - s - e - west);
        }

        return Math.abs(e - west) + Math.abs(s - n);
    }

    function hasRenderableFrame() {
        return video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;
    }

    function renderEdgeFrame() {
        if (!canvas.width || !canvas.height || !hasRenderableFrame()) {
            return false;
        }

        try {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            var frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
            var src = frame.data;
            var edge = new Uint8ClampedArray(src.length);
            var w = canvas.width;
            var h = canvas.height;
            var selectedMethod = edgeMethod.value;
            var threshold = Number(thresholdRange.value);
            var gray = new Uint8ClampedArray(w * h);

            for (var p = 0, g = 0; p < src.length; p += 4, g++) {
                gray[g] = (src[p] * 0.299 + src[p + 1] * 0.587 + src[p + 2] * 0.114) | 0;
            }

            for (var y = 1; y < h - 1; y++) {
                for (var x = 1; x < w - 1; x++) {
                    var i = (y * w + x) * 4;
                    var magnitude = computeMagnitude(gray, x, y, w, selectedMethod);
                    var value = magnitude > threshold ? 255 : 0;

                    edge[i] = value;
                    edge[i + 1] = value;
                    edge[i + 2] = value;
                    edge[i + 3] = 255;
                }
            }

            frame.data.set(edge);
            ctx.putImageData(frame, 0, 0);
            return true;
        } catch (err) {
            // Ignore transient decode-state errors; they can happen between readyState transitions.
            if (err && (err.name === "InvalidStateError" || err.name === "NS_ERROR_NOT_AVAILABLE" || err.name === "SecurityError")) {
                return false;
            }

            status.textContent = "Không thể xử lý frame hiện tại";
            return false;
        }
    }

    function drawEdgeFrame() {
        if (video.paused || video.ended) {
            rafId = null;
            return;
        }

        renderEdgeFrame();
        rafId = requestAnimationFrame(drawEdgeFrame);
    }

    function startProcessing() {
        setCanvasSizeFromVideo();
        status.textContent = "Đang xử lý khung hình...";
        if (!rafId) {
            rafId = requestAnimationFrame(drawEdgeFrame);
        }
    }

    function stopProcessing() {
        status.textContent = "Đã dừng";
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    function updateMeta() {
        meta.textContent = playlist.length + " video trong playlist";
    }

    function initDefaultVideo() {
        var defaultName = "video.webm (mặc định)";
        var defaultUrl = "asset/video.webm";
        var isFileProtocol = window.location.protocol === "file:";

        thresholdValue.textContent = thresholdRange.value;

        // file:// cannot safely read local video pixels into canvas for edge detection.
        if (isFileProtocol) {
            renderPlaylist();
            updateMeta();
            status.textContent = "Hãy upload video mặc định";
            return;
        }

        // Use blob URL for default video so it follows the same path as uploaded files.
        fetch(defaultUrl)
            .then(function (response) {
                if (!response.ok) {
                    throw new Error("Cannot load default video");
                }
                return response.blob();
            })
            .then(function (blob) {
                playlist.push({
                    name: defaultName,
                    url: URL.createObjectURL(blob),
                    isObjectUrl: true
                });
            })
            .catch(function () {
                playlist.push({
                    name: defaultName,
                    url: defaultUrl,
                    isObjectUrl: false
                });
            })
            .finally(function () {
                setActiveVideo(0, false);
                renderPlaylist();
                updateMeta();
            });
    }

    function setActiveVideo(index, autoplay) {
        if (index < 0 || index >= playlist.length) {
            return;
        }

        activeIndex = index;
        video.src = playlist[index].url;
        video.load();
        status.textContent = "Đã chọn: " + playlist[index].name;
        renderPlaylist();

        if (autoplay) {
            video.play().catch(function () {
                status.textContent = "Đã chọn video, nhấn Play để chạy";
            });
        }
    }

    function removeVideo(index) {
        if (index < 0 || index >= playlist.length) {
            return;
        }

        var item = playlist[index];
        if (item.isObjectUrl) {
            URL.revokeObjectURL(item.url);
        }

        playlist.splice(index, 1);

        if (!playlist.length) {
            activeIndex = -1;
            video.removeAttribute("src");
            video.load();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            status.textContent = "Playlist rỗng";
        } else {
            if (activeIndex === index) {
                activeIndex = Math.max(0, index - 1);
                setActiveVideo(activeIndex, false);
            } else if (activeIndex > index) {
                activeIndex -= 1;
            }
        }

        renderPlaylist();
        updateMeta();
    }

    function renderPlaylist() {
        videoList.innerHTML = "";

        if (!playlist.length) {
            var empty = document.createElement("li");
            empty.className = "playlist-item";
            empty.textContent = "Chưa có video. Hãy upload để bắt đầu.";
            videoList.appendChild(empty);
            return;
        }

        for (var i = 0; i < playlist.length; i++) {
            var item = playlist[i];
            var li = document.createElement("li");
            li.className = "playlist-item" + (i === activeIndex ? " active" : "");

            var name = document.createElement("div");
            name.className = "item-name";
            name.textContent = item.name;

            var row = document.createElement("div");
            row.className = "item-row";

            var playBtn = document.createElement("button");
            playBtn.className = "btn play";
            playBtn.type = "button";
            playBtn.textContent = "Phát";
            playBtn.addEventListener("click", (function (idx) {
                return function () {
                    setActiveVideo(idx, true);
                };
            })(i));

            var removeBtn = document.createElement("button");
            removeBtn.className = "btn";
            removeBtn.type = "button";
            removeBtn.textContent = "Xóa";
            removeBtn.addEventListener("click", (function (idx) {
                return function () {
                    removeVideo(idx);
                };
            })(i));

            row.appendChild(playBtn);
            row.appendChild(removeBtn);

            li.appendChild(name);
            li.appendChild(row);
            videoList.appendChild(li);
        }
    }

    picker.addEventListener("change", function (event) {
        var files = event.target.files;
        if (!files || !files.length) {
            return;
        }

        for (var i = 0; i < files.length; i++) {
            var file = files[i];
            playlist.push({
                name: file.name,
                url: URL.createObjectURL(file),
                isObjectUrl: true
            });
        }

        if (activeIndex === -1) {
            setActiveVideo(0, false);
        }

        picker.value = "";
        renderPlaylist();
        updateMeta();
        status.textContent = "Đã thêm video vào playlist";
    });

    clearAllBtn.addEventListener("click", function () {
        for (var i = 0; i < playlist.length; i++) {
            if (playlist[i].isObjectUrl) {
                URL.revokeObjectURL(playlist[i].url);
            }
        }

        playlist = [];
        activeIndex = -1;
        video.removeAttribute("src");
        video.load();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        renderPlaylist();
        updateMeta();
        status.textContent = "Đã xóa toàn bộ playlist local";
    });

    edgeMethod.addEventListener("change", function () {
        status.textContent = "Đổi thuật toán edge: " + edgeMethod.value;
        if (video.src && video.paused && !video.ended) {
            renderEdgeFrame();
        }
    });

    thresholdRange.addEventListener("input", function () {
        thresholdValue.textContent = thresholdRange.value;
        if (video.src && video.paused && !video.ended) {
            renderEdgeFrame();
        }
    });

    video.addEventListener("loadedmetadata", function () {
        setCanvasSizeFromVideo();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        status.textContent = "Video sẵn sàng";
    });

    video.addEventListener("loadeddata", function () {
        if (video.paused && !video.ended) {
            renderEdgeFrame();
        }
    });

    video.addEventListener("play", startProcessing);
    video.addEventListener("pause", stopProcessing);
    video.addEventListener("ended", stopProcessing);

    initDefaultVideo();
})();
