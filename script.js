document.addEventListener('DOMContentLoaded', () => {
    const room = new WebsimSocket();
    let currentUser = null;

    // DOM Elements
    const fileInput = document.getElementById('file-input');
    const uploadBtn = document.getElementById('upload-btn');
    const statusDiv = document.getElementById('status');
    const originalImage = document.getElementById('original-image');
    const animatedGif = document.getElementById('animated-gif');
    const loadingGifDiv = document.getElementById('loading-gif');
    const pfpHistoryDiv = document.getElementById('pfp-history');
    const animationCanvas = document.getElementById('animation-canvas');
    const ctx = animationCanvas.getContext('2d');
    
    // --- Initialization ---
    async function init() {
        try {
            currentUser = await window.websim.getCurrentUser();
            if (currentUser) {
                room.collection('pfp_v1').filter({ user_id: currentUser.id }).subscribe(renderHistory);
            }
        } catch (e) {
            console.error("Could not get current user:", e);
            statusDiv.textContent = "Error: Could not identify user.";
        }
    }

    // --- Event Listeners ---
    uploadBtn.addEventListener('click', handleUploadAndAnimate);

    // --- Core Functions ---
    async function handleUploadAndAnimate() {
        const file = fileInput.files[0];
        if (!file) {
            statusDiv.textContent = 'Please select a file first.';
            statusDiv.style.color = 'red';
            return;
        }
        if (!currentUser) {
            statusDiv.textContent = 'Cannot upload: user not identified.';
            statusDiv.style.color = 'red';
            return;
        }

        setLoadingState(true, 'Uploading image...');

        try {
            // 1. Upload to storage
            const imageUrl = await window.websim.upload(file);
            statusDiv.textContent = 'Image uploaded. Saving record...';

            // 2. Save to database
            const userPfps = room.collection('pfp_v1').filter({ user_id: currentUser.id }).getList();
            const existingPfp = userPfps.find(p => p.image_url === imageUrl);

            if (!existingPfp) {
                 await room.collection('pfp_v1').create({
                    user_id: currentUser.id,
                    image_url: imageUrl,
                });
            }
            
            statusDiv.textContent = 'Record saved. Generating GIF...';

            // 3. Display original image
            originalImage.src = imageUrl;
            originalImage.style.display = 'block';

            // 4. Generate GIF
            await generateAnimatedGif(imageUrl);

        } catch (error) {
            console.error('An error occurred:', error);
            statusDiv.textContent = `Error: ${error.message}`;
            statusDiv.style.color = 'red';
            setLoadingState(false);
        }
    }
    
    function generateAnimatedGif(imageUrl) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.src = imageUrl;
            img.onload = () => {
                animatedGif.style.display = 'none';
                loadingGifDiv.style.display = 'flex';

                const gif = new GIF({
                    workers: 2,
                    quality: 10,
                    workerScript: 'https://cdn.jsdelivr.net/npm/gif.js/dist/gif.worker.js'
                });

                // Set canvas size
                const aspectRatio = img.width / img.height;
                const canvasWidth = 300;
                const canvasHeight = canvasWidth / aspectRatio;
                animationCanvas.width = canvasWidth;
                animationCanvas.height = canvasHeight;

                const frames = 30; // 30 frames for the animation
                const angleRange = 5; // degrees
                const msPerFrame = 50;

                for (let i = 0; i < frames; i++) {
                    const angle = Math.sin( (i / frames) * 2 * Math.PI) * angleRange;
                    drawRotated(img, angle, canvasWidth, canvasHeight);
                    gif.addFrame(ctx, {copy: true, delay: msPerFrame});
                }
                
                gif.on('finished', function(blob) {
                    const gifUrl = URL.createObjectURL(blob);
                    animatedGif.src = gifUrl;
                    setLoadingState(false);
                    resolve();
                });

                gif.render();
            };
            img.onerror = () => {
                reject(new Error('Failed to load image for animation.'));
            };
        });
    }

    function drawRotated(image, degrees, width, height) {
        ctx.clearRect(0, 0, width, height);
        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.rotate(degrees * Math.PI / 180);
        ctx.drawImage(image, -width / 2, -height / 2, width, height);
        ctx.restore();
    }

    function renderHistory(pfps) {
        pfpHistoryDiv.innerHTML = ''; // Clear previous history
        if (!pfps || pfps.length === 0) {
            pfpHistoryDiv.textContent = 'No past images found.';
            return;
        }

        // reverse to show newest first
        pfps.slice().reverse().forEach(pfp => {
            const item = document.createElement('div');
            item.className = 'history-item';
            
            const img = document.createElement('img');
            img.src = pfp.image_url;
            img.alt = `PFP from ${new Date(pfp.created_at).toLocaleDateString()}`;
            img.title = `Click to re-animate this image`;
            
            img.addEventListener('click', () => {
                statusDiv.textContent = 'Re-animating selected image...';
                originalImage.src = pfp.image_url;
                originalImage.style.display = 'block';
                setLoadingState(true, 'Generating GIF...');
                generateAnimatedGif(pfp.image_url).catch(error => {
                    console.error('Failed to re-animate:', error);
                    statusDiv.textContent = `Error: ${error.message}`;
                    statusDiv.style.color = 'red';
                    setLoadingState(false);
                });
            });

            item.appendChild(img);
            pfpHistoryDiv.appendChild(item);
        });
    }
    
    function setLoadingState(isLoading, message = '') {
        uploadBtn.disabled = isLoading;
        statusDiv.textContent = message;
        statusDiv.style.color = isLoading ? '#333' : 'green';

        if (isLoading) {
            originalImage.style.display = 'none';
            animatedGif.style.display = 'none';
            loadingGifDiv.style.display = 'flex';
        } else {
            loadingGifDiv.style.display = 'none';
            animatedGif.style.display = 'block';
        }
    }

    // --- Start the app ---
    init();
});

