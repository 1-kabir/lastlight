/** @type {import('phaser')} */

class MainScene extends Phaser.Scene {
    constructor() {
        super('MainScene');
    }

    init(data) {
        this.levelKey = data.level || 'level1';
        this.isTransitioning = false;
    }

    preload() {
        if (!this.textures.exists('player')) {
            this.load.image('player', 'assets/player.png');
        }
        if (!this.textures.exists('tiles')) {
            this.load.image('tiles', 'tileset_extruded.png');
        }

        const ALL_LEVELS = ['level1', 'level2', 'level3'];
        for (const key of ALL_LEVELS) {
            if (!this.cache.tilemap.exists(key)) {
                this.load.tilemapTiledJSON(key, `levels/${key}.json`);
            }
        }
    }

    generateDarknessTexture() {
        if (this.textures.exists('darkness') && this.textures.exists('darkness_flicker')) return;

        const size = 1000;
        const createTexture = (name, radius, hasDimRing) => {
            if (this.textures.exists(name)) return;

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
                gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
                gradient.addColorStop(0.3, 'rgba(255, 255, 255, 1)');
                gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.3)');
                gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
            } else {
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
        this.isTransitioning = false;
        this.cameras.main.fadeIn(1000, 0, 0, 0);
        this.generateDarknessTexture();

        const map = this.make.tilemap({ key: this.levelKey });
        if (!map) {
            console.error(`Failed to create tilemap for key: ${this.levelKey}`);
            return;
        }
        const tileset = map.addTilesetImage('tileset', 'tiles', 16, 16, 1, 2);
        if (!tileset) {
            console.error(`Failed to load tileset 'tileset' for map: ${this.levelKey}`);
            return;
        }

        const groundLayer = map.createLayer('Ground', tileset, 0, 0);
        const backWallsLayer = map.createLayer('Back Walls', tileset, 0, 0);
        if (backWallsLayer) backWallsLayer.setDepth(1);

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
                        0
                    );
                    customColliders.add(rect);
                });
            }
        }

        const spawnPoint = map.findObject("Positions", obj => obj.name && obj.name.trim() === "PlayerSpawn");
        const startX = spawnPoint ? spawnPoint.x : 400;
        const startY = spawnPoint ? spawnPoint.y : 300;

        if (!spawnPoint) {
            console.warn(`PlayerSpawn not found in level: ${this.levelKey}. Using default position.`);
        }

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

        const frontWallsLayer = map.createLayer('Front Walls', tileset, 0, 0);
        if (frontWallsLayer) {
            frontWallsLayer.setDepth(10);
            frontWallsLayer.setCollisionByProperty({ collides: true });
            this.physics.add.collider(this.player, frontWallsLayer);
        }

        this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
        this.cameras.main.startFollow(this.player, false);
        this.cameras.main.setZoom(3);

        const exitObj = map.findObject("Positions", obj => obj.name && obj.name.trim() === "PlayerExit");
        if (exitObj) {
            const width = exitObj.width || 16;
            const height = exitObj.height || 16;
            this.exitPoint = { x: exitObj.x + width / 2, y: exitObj.y + height / 2 };
            const exitZone = this.add.zone(this.exitPoint.x, this.exitPoint.y, width, height);
            this.physics.add.existing(exitZone, true);

            this.physics.add.overlap(this.player, exitZone, () => {
                if (this.isTransitioning) return;
                this.isTransitioning = true;

                this.cameras.main.fadeOut(1000, 0, 0, 0);
                this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                    const currentNum = parseInt(this.levelKey.replace('level', '')) || 1;
                    let nextNum = currentNum + 1;
                    if (nextNum > 3) nextNum = 1;
                    const nextLevel = `level${nextNum}`;
                    this.scene.start('MainScene', { level: nextLevel });
                });
            });
        }

        this.flickerSprite = this.add.image(this.player.x, this.player.y, 'darkness_flicker');
        this.flickerSprite.setDepth(49);

        this.darknessSprite = this.add.image(this.player.x, this.player.y, 'darkness');
        this.darknessSprite.setDepth(50);

        this.textures.get('darkness').setFilter(Phaser.Textures.FilterMode.LINEAR);
        this.textures.get('darkness_flicker').setFilter(Phaser.Textures.FilterMode.LINEAR);

        this.battery = 100;
        this.keys = this.input.keyboard.addKeys('W,A,S,D');

        this.scheduleNextFlicker();

        this.heartbeatAudioPool = [];
        for (let i = 0; i < 50; i++) {
            const audio = new Audio('assets/heartbeat.mp3');
            audio.preload = 'auto';
            this.heartbeatAudioPool.push(audio);
        }
        this.heartbeatPoolIndex = 0;
        this.nextHeartbeatTime = 0;
        this.hasMoved = false;

        this.powerups = {
            1: { cost: 5, cooldownDuration: 15000, activeDuration: 5000, nextTime: 0, deactivateTime: 0, active: false },
            2: { cost: 15, cooldownDuration: 40000, activeDuration: 7000, nextTime: 0, deactivateTime: 0, active: false },
            3: { cost: 30, cooldownDuration: 80000, activeDuration: 15000, nextTime: 0, deactivateTime: 0, active: false }
        };
        this.powerKeys = this.input.keyboard.addKeys('ONE,TWO,THREE');

        this.isBatteryFrozen = window.__devBatteryFrozen || false;
        this.isInfiniteBattery = window.__devInfiniteBattery || false;

        if (window.__devDarknessRemoved) {
            this.darknessSprite.setVisible(false);
            this.flickerSprite.setVisible(false);
        }

        window.setInfiniteBattery = (enabled = true) => {
            this.isInfiniteBattery = enabled;
            window.__devInfiniteBattery = enabled;
            if (enabled) {
                this.battery = 100;
                this.isBatteryFrozen = false;
                window.__devBatteryFrozen = false;
                console.log("Infinite Battery: ENABLED");
            } else {
                console.log("Infinite Battery: DISABLED");
            }
        };

        window.freezeBattery = (enabled = true) => {
            this.isBatteryFrozen = enabled;
            window.__devBatteryFrozen = enabled;
            console.log(`Battery Frozen: ${enabled ? "ENABLED" : "DISABLED"}`);
        };

        window.removeDarkness = (enabled = true) => {
            window.__devDarknessRemoved = enabled;
            if (this.darknessSprite) this.darknessSprite.setVisible(!enabled);
            if (this.flickerSprite) this.flickerSprite.setVisible(!enabled);
            console.log(`Darkness Removed: ${enabled ? "ENABLED" : "DISABLED"}`);
        };

        console.log("Debug commands available: window.setInfiniteBattery(bool), window.freezeBattery(bool), and window.removeDarkness(bool)");
    }

    scheduleNextFlicker() {
        const delay = Phaser.Math.Between(5000, 10000);
        this.time.delayedCall(delay, () => {
            this.performFlicker();
            this.scheduleNextFlicker();
        });
    }

    performFlicker() {
        if (this.powerups && this.powerups[2].active) return;

        this.flickerTween = this.tweens.add({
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
        if (Phaser.Input.Keyboard.JustDown(this.powerKeys.ONE) && time > this.powerups[1].nextTime && this.battery >= this.powerups[1].cost) {
            this.battery -= this.powerups[1].cost;
            this.powerups[1].active = true;
            this.powerups[1].deactivateTime = time + this.powerups[1].activeDuration;
            this.powerups[1].nextTime = time + this.powerups[1].cooldownDuration;
            this.game.events.emit('powerupActivated', { id: 1, cooldown: this.powerups[1].cooldownDuration });
        }
        if (this.powerups[1].active && time > this.powerups[1].deactivateTime) {
            this.powerups[1].active = false;
        }

        if (Phaser.Input.Keyboard.JustDown(this.powerKeys.TWO) && time > this.powerups[2].nextTime && this.battery >= this.powerups[2].cost) {
            this.battery -= this.powerups[2].cost;
            this.powerups[2].active = true;
            this.powerups[2].deactivateTime = time + this.powerups[2].activeDuration;
            this.powerups[2].nextTime = time + this.powerups[2].cooldownDuration;
            this.game.events.emit('powerupActivated', { id: 2, cooldown: this.powerups[2].cooldownDuration });

            if (this.flickerTween && this.flickerTween.isPlaying()) {
                this.flickerTween.stop();
                this.darknessSprite.alpha = 1;
            }
        }
        if (this.powerups[2].active && time > this.powerups[2].deactivateTime) {
            this.powerups[2].active = false;
        }

        if (Phaser.Input.Keyboard.JustDown(this.powerKeys.THREE) && time > this.powerups[3].nextTime && this.battery >= this.powerups[3].cost) {
            this.battery -= this.powerups[3].cost;
            this.powerups[3].active = true;
            this.powerups[3].deactivateTime = time + this.powerups[3].activeDuration;
            this.powerups[3].nextTime = time + this.powerups[3].cooldownDuration;
            this.game.events.emit('powerupActivated', { id: 3, cooldown: this.powerups[3].cooldownDuration });
        }

        if (this.powerups[3].active && time > this.powerups[3].deactivateTime) {
            this.powerups[3].active = false;
        }

        if (this.powerups[3].active && this.exitPoint) {
            const cam = this.cameras.main;
            const bounds = cam.worldView;
            const onScreen = bounds.contains(this.exitPoint.x, this.exitPoint.y);

            if (onScreen) {
                this.game.events.emit('compassUpdate', { active: true, onScreen: true, time });
            } else {
                const angle = Phaser.Math.Angle.Between(bounds.centerX, bounds.centerY, this.exitPoint.x, this.exitPoint.y);
                this.game.events.emit('compassUpdate', { active: true, onScreen: false, angle, time });
            }
        } else {
            this.game.events.emit('compassUpdate', { active: false });
        }

        let speed = 60;
        if (this.powerups[1].active) speed = 100;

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

        let batteryScale = 0.4 + (this.battery / 100) * 0.6;
        if (this.powerups[2].active) {
            batteryScale = 2.0;
        }
        this.darknessSprite.setScale(batteryScale);
        this.flickerSprite.setScale(batteryScale);

        this.darknessSprite.setPosition(this.player.x, this.player.y);
        this.flickerSprite.setPosition(this.player.x, this.player.y);

        const isMoving = vx !== 0 || vy !== 0;

        if (isMoving && !this.hasMoved) {
            this.hasMoved = true;
        }

        const drainRate = isMoving ? 1.0 : 0.2;

        if (this.isInfiniteBattery) {
            this.battery = 100;
        } else if (!this.isBatteryFrozen) {
            this.battery = Math.max(0, this.battery - (drainRate * delta / 1000));
        }

        this.game.events.emit('batteryUpdate', this.battery);

        if (this.hasMoved && time > this.nextHeartbeatTime) {
            const batteryRatio = Math.max(0, this.battery / 100);

            const volume = 0.5 + ((1 - batteryRatio) * 0.5);

            const delay = 500 + (batteryRatio * 4000);

            for (let i = 0; i < 2; i++) {
                const sound = this.heartbeatAudioPool[this.heartbeatPoolIndex];
                sound.volume = volume;

                if (sound.readyState >= 1) {
                    sound.currentTime = 0;
                }
                sound.play().catch(e => console.warn('Audio play blocked:', e));

                this.heartbeatPoolIndex = (this.heartbeatPoolIndex + 1) % this.heartbeatAudioPool.length;
            }

            this.nextHeartbeatTime = time + delay;
        }
    }
}

class UIScene extends Phaser.Scene {
    constructor() {
        super({ key: 'UIScene', active: true });
    }

    preload() {
        this.load.image('icon1', 'assets/1.png');
        this.load.image('icon2', 'assets/2.png');
        this.load.image('icon3', 'assets/3.png');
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

        this.powerupUI = {};
        const startX = 640;
        const startY = 540;
        const spacing = 60;

        for (let i = 1; i <= 3; i++) {
            const x = startX + (i - 1) * spacing;

            this.add.rectangle(x, startY, 50, 50, 0x1a1a1a).setStrokeStyle(2, 0x444444);

            const icon = this.add.image(x, startY, `icon${i}`);
            icon.setDisplaySize(40, 40);

            const overlay = this.add.rectangle(x, startY + 24, 48, 48, 0xffffff, 0.5);
            overlay.setOrigin(0.5, 1);
            overlay.scaleY = 0;

            this.powerupUI[i] = {
                overlay: overlay,
                cooldownEnd: 0,
                cooldownTotal: 1
            };
        }

        this.game.events.on('powerupActivated', (data) => {
            const ui = this.powerupUI[data.id];
            if (ui) {
                ui.cooldownEnd = this.time.now + data.cooldown;
                ui.cooldownTotal = data.cooldown;
            }
        });

        this.compassGfx = this.add.graphics();
        this.compassGfx.setDepth(100);
        this.compassData = { active: false };

        this.game.events.on('compassUpdate', (data) => {
            this.compassData = data;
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

        this.compassGfx.clear();
        if (this.compassData.active) {
            const W = this.cameras.main.width;
            const H = this.cameras.main.height;
            const pulseAlpha = Math.abs(Math.sin(this.compassData.time / 200)) * 0.8 + 0.2;

            if (this.compassData.onScreen) {
                this.compassGfx.lineStyle(4, 0xff0000, pulseAlpha * 0.8);
                this.compassGfx.strokeRect(0, 0, W, H);
            } else {
                const angle = this.compassData.angle;
                const halfW = W / 2;
                const halfH = H / 2;

                const tanA = Math.tan(angle);
                let edgeX, edgeY;
                if (Math.abs(Math.cos(angle)) * halfH > Math.abs(Math.sin(angle)) * halfW) {
                    edgeX = Math.cos(angle) > 0 ? halfW : -halfW;
                    edgeY = edgeX * tanA;
                } else {
                    edgeY = Math.sin(angle) > 0 ? halfH : -halfH;
                    edgeX = edgeY / tanA;
                }
                edgeX = Phaser.Math.Clamp(halfW + edgeX, 10, W - 10);
                edgeY = Phaser.Math.Clamp(halfH + edgeY, 10, H - 10);

                this.compassGfx.fillStyle(0xff0000, pulseAlpha * 0.4);
                this.compassGfx.fillCircle(edgeX, edgeY, 10);
                this.compassGfx.fillStyle(0xff0000, pulseAlpha);
                this.compassGfx.fillCircle(edgeX, edgeY, 4);
            }
        }

        const now = this.time.now;
        for (let i = 1; i <= 3; i++) {
            const ui = this.powerupUI[i];
            if (now < ui.cooldownEnd) {
                const remaining = ui.cooldownEnd - now;
                ui.overlay.scaleY = remaining / ui.cooldownTotal;
            } else {
                ui.overlay.scaleY = 0;
            }
        }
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
