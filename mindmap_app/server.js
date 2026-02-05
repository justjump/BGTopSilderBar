const express = require('express');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const app = express();
const PORT = 3000;

app.use(bodyParser.json({ limit: '50mb' })); // Limit increased for base64 images
app.use(express.static('public'));
app.use('/thumbnails', express.static('thumbnails'));

const MAPS_DIR = path.join(__dirname, 'maps');
const THUMB_DIR = path.join(__dirname, 'thumbnails');

// Ensure directories exist
if (!fs.existsSync(MAPS_DIR)) fs.mkdirSync(MAPS_DIR);
if (!fs.existsSync(THUMB_DIR)) fs.mkdirSync(THUMB_DIR);

// List maps
app.get('/api/maps', (req, res) => {
    fs.readdir(MAPS_DIR, (err, files) => {
        if (err) return res.status(500).json({ error: 'Failed to read directory' });

        const maps = files
            .filter(file => file.endsWith('.km'))
            .map(file => {
                const id = file.replace('.km', '');
                // Check if thumbnail exists
                const thumbExists = fs.existsSync(path.join(THUMB_DIR, `${id}.png`));
                return {
                    id: id,
                    name: id,
                    thumbnail: thumbExists ? `/thumbnails/${id}.png` : null
                };
            });
        res.json(maps);
    });
});

// Helper to sanitize filename
const sanitizeId = (id) => {
    return id.replace(/[^a-zA-Z0-9_-]/g, '');
};

// Get map content
app.get('/api/maps/:id', (req, res) => {
    const id = sanitizeId(req.params.id);
    const filePath = path.join(MAPS_DIR, `${id}.km`);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Map not found' });

    fs.readFile(filePath, 'utf8', (err, data) => {
        if (err) return res.status(500).json({ error: 'Failed to read file' });
        try {
            res.json(JSON.parse(data));
        } catch (e) {
            res.status(500).json({ error: 'Invalid file format' });
        }
    });
});

// Create new map
app.post('/api/create', (req, res) => {
    const id = `map_${Date.now()}`;
    const initialData = {
        root: {
            id: 'root',
            text: 'Central Topic',
            children: []
        },
        layout: 'tree', // Default layout
        theme: 'default'
    };

    fs.writeFile(path.join(MAPS_DIR, `${id}.km`), JSON.stringify(initialData, null, 2), (err) => {
        if (err) return res.status(500).json({ error: 'Failed to create map' });
        res.json({ id });
    });
});

// Save map (content + thumbnail)
app.post('/api/save', (req, res) => {
    const { id, data, thumbnail } = req.body;

    if (!id || !data) return res.status(400).json({ error: 'Missing id or data' });

    const safeId = sanitizeId(id);

    // Save Data
    fs.writeFile(path.join(MAPS_DIR, `${safeId}.km`), JSON.stringify(data, null, 2), (err) => {
        if (err) return res.status(500).json({ error: 'Failed to save map data' });

        // Save Thumbnail if provided
        if (thumbnail) {
            const base64Data = thumbnail.replace(/^data:image\/png;base64,/, "");
            fs.writeFile(path.join(THUMB_DIR, `${safeId}.png`), base64Data, 'base64', (err) => {
                if (err) console.error('Failed to save thumbnail', err);
            });
        }

        res.json({ success: true });
    });
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
