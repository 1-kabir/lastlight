/** @type {import('phaser')} */

class MainScene extends Phaser.Scene {
    constructor() {
        super('MainScene');
    }

    init(data) {
        this.levelKey = data.level || 'level1';
    }

    preload() {
        this.load.image('player', 'player.png');
        this.load.image('tiles', 'tileset.png');
        this.load.tilemapTiledJSON(this.levelKey, `${this.levelKey}.json`);
    }

    generateDarknessTexture() {
        const size = 1000;
        const createTexture = (name, radius, hasDimRing) => {
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');

            ctx.fillStyle = 'rgb(0, 0, 0)';
            ctx.fillRect(0, 0, size, size);

            ctx.globalCompositeOperation = 'destination-out';

            const gradient = ctx.createRadialGradient(
                size / 2, size / 2, 0,
                size / 2, size / 2, hasDimRing ? radius * 2 : radius
            );

            if (hasDimRing) {
                // Soft center core
                gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
                gradient.addColorStop(0.3, 'rgba(255, 255, 255, 1)');
                // Soft transition to dim outer ring
                gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.3)');
                // Soft diffusion into total darkness
                gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
            } else {
                // Wide, soft diffusion for default light
                gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
                gradient.addColorStop(0.4, 'rgba(255, 255, 255, 1)');
                gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
            }

            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, size, size);
            this.textures.addCanvas(name, canvas);
        };

        createTexture('darkness', 40, false);
        createTexture('darkness_flicker', 40, true);
    }

    create() {
        this.generateDarknessTexture();

        // Map Setup
        const map = this.make.tilemap({ key: this.levelKey });
        const tileset = map.addTilesetImage('tileset', 'tiles');

        // Layers (ordered for Z-depth)
        const groundLayer = map.createLayer('Ground', tileset, 0, 0);
        const backWallsLayer = map.createLayer('Back Walls', tileset, 0, 0);
        if (backWallsLayer) backWallsLayer.setDepth(1);

        //Custom Collision for Back Walls (Bottom 4 pixels only)
        const customColliders = this.physics.add.staticGroup();
        if (backWallsLayer) {
            const collisionTiles = backWallsLayer.filterTiles(tile => tile.properties && tile.properties.collides);
            if (collisionTiles) {
                collisionTiles.forEach(tile => {
                    const rect = this.add.rectangle(
                        tile.pixelX + tile.width / 2,
                        tile.pixelY + tile.height - 2,
                        tile.width,
                        4,
                        0x000000,
                        0 // Invisible
                    );
                    customColliders.add(rect);
                });
            }
        }

        // Player Setup
        const spawnPoint = map.findObject("Positions", obj => obj.name === "PlayerSpawn");
        const startX = spawnPoint ? spawnPoint.x : 400;
        const startY = spawnPoint ? spawnPoint.y : 300;

        this.player = this.physics.add.sprite(startX, startY, 'player');
        this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
        this.player.setCollideWorldBounds(true);
        this.player.setScale(1.25);
        this.player.setDepth(15);

        const hitWidth = this.player.width - 6;
        const hitHeight = 8;
        this.player.body.setSize(hitWidth, hitHeight);
        this.player.body.setOffset(3, this.player.height - hitHeight);

        this.physics.add.collider(this.player, customColliders);

        // Front Walls Layer
        const frontWallsLayer = map.createLayer('Front Walls', tileset, 0, 0);
        if (frontWallsLayer) {
            frontWallsLayer.setDepth(10);
            frontWallsLayer.setCollisionByProperty({ collides: true });
            this.physics.add.collider(this.player, frontWallsLayer);
        }

        // Camera Setup
        this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
        this.cameras.main.startFollow(this.player, false);
        this.cameras.main.setZoom(3);

        // Exit Logic
        const exitObj = map.findObject("Positions", obj => obj.name === "PlayerExit");
        if (exitObj) {
            const width = exitObj.width || 16;
            const height = exitObj.height || 16;
            const exitZone = this.add.zone(exitObj.x + width / 2, exitObj.y + height / 2, width, height);
            this.physics.add.existing(exitZone, true);

            this.physics.add.overlap(this.player, exitZone, () => {
                const currentNum = parseInt(this.levelKey.replace('level', '')) || 1;
                const nextLevel = `level${currentNum + 1}`;
                this.scene.restart({ level: nextLevel });
            });
        }

        // Dual Darkness System
        this.flickerSprite = this.add.image(this.player.x, this.player.y, 'darkness_flicker');
        this.flickerSprite.setDepth(49);

        this.darknessSprite = this.add.image(this.player.x, this.player.y, 'darkness');
        this.darknessSprite.setDepth(50);

        this.textures.get('darkness').setFilter(Phaser.Textures.FilterMode.LINEAR);
        this.textures.get('darkness_flicker').setFilter(Phaser.Textures.FilterMode.LINEAR);

        // Battery State
        this.battery = 100;
        this.keys = this.input.keyboard.addKeys('W,A,S,D');

        //Flashlight Flicker Logic
        this.scheduleNextFlicker();

        // Heartbeat Logic
        this.heartbeatAudio = new Audio('heartbeat.mp3');
        this.nextHeartbeatTime = 0;
        this.hasMoved = false; // Require user interaction to start audio
    }

    scheduleNextFlicker() {
        const delay = Phaser.Math.Between(5000, 10000);
        this.time.delayedCall(delay, () => {
            this.performFlicker();
            this.scheduleNextFlicker();
        });
    }

    performFlicker() {
        this.tweens.add({
            targets: this.darknessSprite,
            alpha: { from: 1, to: 0.2 },
            duration: 120,
            yoyo: true,
            repeat: 2,
            ease: 'Cubic.easeInOut'
        });

        this.time.addEvent({
            delay: 30,
            repeat: 10,
            callback: () => {
                const offX = Phaser.Math.Between(-2, 2);
                const offY = Phaser.Math.Between(-2, 2);
                this.darknessSprite.x = this.player.x + offX;
                this.darknessSprite.y = this.player.y + offY;
                this.flickerSprite.x = this.player.x + offX;
                this.flickerSprite.y = this.player.y + offY;
            }
        });
    }

    update(time, delta) {
        const speed = 60;
        let vx = 0;
        let vy = 0;

        if (this.keys.A.isDown) {
            vx = -1;
            this.player.setFlipX(true);
        } else if (this.keys.D.isDown) {
            vx = 1;
            this.player.setFlipX(false);
        }

        if (this.keys.W.isDown) vy = -1;
        else if (this.keys.S.isDown) vy = 1;

        if (vx !== 0 || vy !== 0) {
            const length = Math.sqrt(vx * vx + vy * vy);
            this.player.setVelocity((vx / length) * speed, (vy / length) * speed);
        } else {
            this.player.setVelocity(0);
        }

        //  Progressive Light reduction
        const batteryScale = 0.4 + (this.battery / 100) * 0.6;
        this.darknessSprite.setScale(batteryScale);
        this.flickerSprite.setScale(batteryScale);

        this.darknessSprite.setPosition(this.player.x, this.player.y);
        this.flickerSprite.setPosition(this.player.x, this.player.y);

        // Dynamic Battery Drain
        const isMoving = vx !== 0 || vy !== 0;
        
        if (isMoving && !this.hasMoved) {
            this.hasMoved = true;
        }
        
        const drainRate = isMoving ? 1.0 : 0.2;
        this.battery = Math.max(0, this.battery - (drainRate * delta / 1000));

        this.game.events.emit('batteryUpdate', this.battery);

        // Heartbeat Update Logic
        if (this.hasMoved && time > this.nextHeartbeatTime) {
            const batteryRatio = Math.max(0, this.battery / 100);
            
            // Volume: 0.1 at 100%, 1.0 at 0%
            const volume = 0.1 + ((1 - batteryRatio) * 0.9);
            
            // Delay: 3000ms at 100%, 500ms at 0%
            const delay = 500 + (batteryRatio * 2500);

            // Play the sound
            this.heartbeatAudio.volume = volume;
            // Catch error if autoplay is blocked
            this.heartbeatAudio.currentTime = 0;
            this.heartbeatAudio.play().catch(e => console.warn('Audio play blocked:', e));

            this.nextHeartbeatTime = time + delay;
        }
    }
}

class UIScene extends Phaser.Scene {
    constructor() {
        super({ key: 'UIScene', active: true });
    }

    create() {
        const baseX = 60;
        const baseY = 80;

        this.add.rectangle(baseX + 5, baseY + 5, 36, 74, 0x000000, 0.6);
        this.add.rectangle(baseX + 5, baseY - 37, 16, 10, 0x000000, 0.6);
        this.add.rectangle(baseX, baseY - 40, 16, 10, 0x1a1a1a);
        this.add.rectangle(baseX, baseY - 40, 10, 6, 0x94a3b8);
        this.add.rectangle(baseX, baseY, 36, 74, 0x1a1a1a);
        this.add.rectangle(baseX, baseY, 28, 66, 0x222222);

        this.batteryFill = this.add.rectangle(baseX, baseY + 33, 24, 62, 0x22c55e).setOrigin(0.5, 1);
        this.add.rectangle(baseX - 8, baseY, 4, 62, 0xffffff, 0.15);

        this.targetPct = 1;
        this.currentPct = 1;

        this.game.events.on('batteryUpdate', (battery) => {
            this.targetPct = battery / 100;
        });
    }

    update() {
        this.currentPct = Phaser.Math.Linear(this.currentPct, this.targetPct, 0.1);
        this.batteryFill.scaleY = this.currentPct;

        let color;
        if (this.currentPct > 0.6) {
            const t = (this.currentPct - 0.6) / 0.4;
            color = Phaser.Display.Color.Interpolate.ColorWithColor(
                Phaser.Display.Color.ValueToColor(0xeab308),
                Phaser.Display.Color.ValueToColor(0x22c55e),
                100, t * 100
            );
        } else if (this.currentPct > 0.2) {
            const t = (this.currentPct - 0.2) / 0.4;
            color = Phaser.Display.Color.Interpolate.ColorWithColor(
                Phaser.Display.Color.ValueToColor(0xef4444),
                Phaser.Display.Color.ValueToColor(0xeab308),
                100, t * 100
            );
        } else {
            color = Phaser.Display.Color.ValueToColor(0xef4444);
        }

        this.batteryFill.fillColor = Phaser.Display.Color.GetColor(color.r, color.g, color.b);
    }
}

const config = {
    type: Phaser.AUTO,
    width: 800,
    height: 600,
    parent: 'game-container',
    backgroundColor: '#000000',
    pixelArt: true,
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
    },
    physics: {
        default: 'arcade',
        arcade: {
            gravity: { y: 0 },
            debug: false
        }
    },
    scene: [MainScene, UIScene]
};

const game = new Phaser.Game(config);
