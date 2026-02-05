class MindMap {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.width = this.container.clientWidth;
        this.height = this.container.clientHeight;
        this.data = null;
        this.id = null;
        this.selectedNode = null;

        // SVG Setup
        this.svg = d3.select(this.container).append('svg')
            .attr('width', '100%')
            .attr('height', '100%')
            .style('background-color', '#fff');

        this.g = this.svg.append('g');

        this.zoom = d3.zoom()
            .scaleExtent([0.1, 4])
            .on("zoom", (event) => {
                this.g.attr("transform", event.transform);
            });

        this.svg.call(this.zoom).on("dblclick.zoom", null);

        // Layout state
        this.layoutType = 'force';
        this.simulation = null;

        // Create hidden file input for images
        this.fileInput = document.createElement('input');
        this.fileInput.type = 'file';
        this.fileInput.accept = 'image/*';
        this.fileInput.style.display = 'none';
        document.body.appendChild(this.fileInput);
        this.fileInput.addEventListener('change', (e) => this.handleImageUpload(e));

        // Global Shortcuts
        document.addEventListener('keydown', (e) => this.handleKeydown(e));

        // Deselect on background click
        this.svg.on('click', () => {
             this.selectedNode = null;
             this.g.selectAll("rect")
                .attr("stroke", "#2563eb")
                .attr("stroke-width", 1.5);
        });
    }

    async load(id) {
        this.id = id;
        try {
            const res = await fetch(`/api/maps/${id}`);
            const json = await res.json();
            this.data = json.root || json;
            if (json.layout) this.layoutType = json.layout;

            const selector = document.getElementById('layout-select');
            if(selector) selector.value = this.layoutType;

            this.update();
        } catch (e) {
            console.error('Error loading map:', e);
        }
    }

    changeLayout(type) {
        this.layoutType = type;
        this.update();
    }

    update() {
        if (this.simulation) this.simulation.stop();
        this.g.selectAll("*").remove();
        this.root = d3.hierarchy(this.data);

        if (this.layoutType === 'tree') {
            this.renderTree();
        } else {
            this.renderForce();
        }
    }

    renderTree() {
        const treeLayout = d3.tree().size([this.height - 100, this.width - 200]);
        treeLayout(this.root);

        // Links
        this.g.append('g')
            .selectAll('path')
            .data(this.root.links())
            .join('path')
            .attr('class', 'link')
            .attr('d', d3.linkHorizontal()
                .x(d => d.y)
                .y(d => d.x)
            );

        // Nodes
        const nodes = this.g.append('g')
            .selectAll('g')
            .data(this.root.descendants())
            .join('g')
            .attr('transform', d => `translate(${d.y},${d.x})`);

        this.drawNodes(nodes);
        this.svg.call(this.zoom.transform, d3.zoomIdentity.translate(100, 0).scale(1));
    }

    renderForce() {
        const links = this.root.links();
        const nodes = this.root.descendants();

        this.simulation = d3.forceSimulation(nodes)
            .force("link", d3.forceLink(links).id(d => d.id).distance(150))
            .force("charge", d3.forceManyBody().strength(-1000))
            .force("center", d3.forceCenter(this.width / 2, this.height / 2))
            .force("collide", d3.forceCollide(80));

        const link = this.g.append("g")
            .attr("stroke", "#999")
            .attr("stroke-opacity", 0.6)
            .selectAll("path")
            .data(links)
            .join("path")
            .attr("class", "link")
            .attr("fill", "none");

        const node = this.g.append("g")
            .selectAll("g")
            .data(nodes)
            .join("g")
            .call(d3.drag()
                .on("start", (event, d) => {
                    if (!event.active) this.simulation.alphaTarget(0.3).restart();
                    d.fx = d.x;
                    d.fy = d.y;
                })
                .on("drag", (event, d) => {
                    d.fx = event.x;
                    d.fy = event.y;
                })
                .on("end", (event, d) => {
                    if (!event.active) this.simulation.alphaTarget(0);
                    d.fx = null;
                    d.fy = null;
                }));

        this.drawNodes(node);

        this.simulation.on("tick", () => {
            link.attr("d", d => {
                return `M${d.source.x},${d.source.y}C${(d.source.x + d.target.x)/2},${d.source.y} ${(d.source.x + d.target.x)/2},${d.target.y} ${d.target.x},${d.target.y}`;
            });
            node.attr("transform", d => `translate(${d.x},${d.y})`);
        });
    }

    drawNodes(nodeSelection) {
        nodeSelection.attr("class", "node");

        // Background Rect
        nodeSelection.append("rect")
            .attr("width", 140)
            .attr("height", 60)
            .attr("x", -70)
            .attr("y", -30)
            .attr("fill", d => d.data.color || (d.children ? "#e0f2fe" : "#fff"))
            .attr("stroke", d => d === this.selectedNode ? "#f59e0b" : "#2563eb")
            .attr("stroke-width", d => d === this.selectedNode ? 3 : 1.5)
            .attr("rx", 8);

        // ForeignObject
        const fo = nodeSelection.append("foreignObject")
            .attr("width", 140)
            .attr("height", 60)
            .attr("x", -70)
            .attr("y", -30);

        const div = fo.append("xhtml:div")
            .attr("class", "node-content");

        // Image
        div.filter(d => d.data.image).append("img")
            .attr("src", d => d.data.image)
            .style("max-width", "100%")
            .style("width", d => d.data.imageSize ? d.data.imageSize.width : "auto")
            .style("height", d => d.data.imageSize ? d.data.imageSize.height : "auto")
            .style("max-height", d => d.data.imageSize ? "none" : "40px");

        // Text
        div.append("span")
            .text(d => d.data.text || "New Node");

        // Click Selection
        nodeSelection.on("click", (e, d) => {
            e.stopPropagation();
            this.selectNode(d);
        });

        // Double Click Edit
        nodeSelection.on("dblclick", (e, d) => {
            e.stopPropagation();
            this.editNodeText(d);
        });
    }

    selectNode(d) {
        this.selectedNode = d;
        this.g.selectAll("rect")
            .attr("stroke", n => n === d ? "#f59e0b" : "#2563eb")
            .attr("stroke-width", n => n === d ? 3 : 1.5);
    }

    editNodeText(d) {
        const newText = prompt("Edit Node Text:", d.data.text);
        if (newText !== null) {
            d.data.text = newText;
            this.update();
        }
    }

    resizeImage() {
        if (!this.selectedNode || !this.selectedNode.data.image) {
            alert("Please select a node with an image.");
            return;
        }
        const width = prompt("Enter width (e.g. 50px, 100px):", "50px");
        if (width) {
            this.selectedNode.data.imageSize = { width: width, height: 'auto' };
            this.update();
        }
    }

    handleKeydown(e) {
        if (!this.selectedNode) return;

        if (e.target.tagName === 'INPUT' || e.target.isContentEditable) return;

        if (e.key === 'Tab') {
            e.preventDefault();
            this.addChildNode(this.selectedNode);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            this.addSiblingNode(this.selectedNode);
        } else if (e.key === 'Backspace' || e.key === 'Delete') {
            this.deleteNode(this.selectedNode);
        }
    }

    addChildNode(parent) {
        const newNode = {
            id: `node_${Date.now()}`,
            text: "New Child",
            children: []
        };
        if (!parent.data.children) parent.data.children = [];
        parent.data.children.push(newNode);
        this.update();
    }

    addSiblingNode(node) {
        if (node.depth === 0) return;

        const parent = node.parent;
        const newNode = {
            id: `node_${Date.now()}`,
            text: "New Topic",
            children: []
        };
        parent.data.children.push(newNode);
        this.update();
    }

    deleteNode(node) {
        if (node.depth === 0) return;

        const parent = node.parent;
        const index = parent.data.children.indexOf(node.data);
        if (index > -1) {
            parent.data.children.splice(index, 1);
            this.selectedNode = null;
            this.update();
        }
    }

    changeColor() {
        if (!this.selectedNode) {
             alert("Please select a node first.");
             return;
        }
        const color = prompt("Enter color (hex or name):", this.selectedNode.data.color || "#e0f2fe");
        if (color) {
            this.selectedNode.data.color = color;
            this.update();
        }
    }

    insertImage() {
        if (!this.selectedNode) {
            alert("Please select a node first.");
            return;
        }
        this.fileInput.click();
    }

    handleImageUpload(e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            this.selectedNode.data.image = event.target.result;
            this.update();
            this.fileInput.value = '';
        };
        reader.readAsDataURL(file);
    }

    async save() {
        const status = document.getElementById('status');
        status.innerText = "Saving...";

        try {
            // Capture the container to exclude toolbar
            const canvas = await html2canvas(this.container, {
                ignoreElements: (element) => element.classList.contains('toolbar') // Just in case
            });
            const thumbData = canvas.toDataURL("image/png");

            const payload = {
                id: this.id,
                data: {
                    root: this.data,
                    layout: this.layoutType
                },
                thumbnail: thumbData
            };

            const res = await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                status.innerText = "Saved!";
                setTimeout(() => status.innerText = "", 2000);
            } else {
                status.innerText = "Error saving.";
            }
        } catch (e) {
            console.error(e);
            status.innerText = "Error saving.";
        }
    }
}

const app = new MindMap('editor-container');
const urlParams = new URLSearchParams(window.location.search);
const mapId = urlParams.get('id');
const isBatchMode = urlParams.get('batch') === 'true';

if (mapId) {
    app.load(mapId).then(() => {
        if (isBatchMode) {
            // Wait for layout to settle (especially force layout)
            setTimeout(() => {
                app.save().then(() => {
                    window.parent.postMessage({ type: 'batch-complete', id: mapId }, '*');
                });
            }, 2000);
        }
    });
}
