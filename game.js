/** @type {import('phaser')} */

// --- SCENES ---
class TitleScene extends Phaser.Scene {
    constructor() {
        super('TitleScene');
    }

    create() {
        this.cameras.main.fadeIn(1000, 0, 0, 0);
        if (this.scene.isActive('UIScene')) {
            this.scene.stop('UIScene');
        }

        const width = this.cameras.main.width;
        const height = this.cameras.main.height;

        const title = this.add.text(width / 2, height / 2 - 100, 'LAST LIGHT', {
            fontFamily: '"Rubik Storm"',
            fontSize: '80px',
            color: '#ffffff'
        }).setOrigin(0.5);

        const buttonStyle = {
            fontFamily: '"Rethink Sans"',
            fontSize: '32px',
            color: '#ffffff',
            backgroundColor: '#1a1a1a',
            padding: { x: 40, y: 15 }
        };

        const newButton = this.add.text(width / 2, height / 2 + 50, 'NEW', buttonStyle)
            .setOrigin(0.5)
            .setInteractive({ useHandCursor: true });

        const hasSave = localStorage.getItem('lastlight_level');
        const resumeButton = this.add.text(width / 2, height / 2 + 140, 'RESUME', buttonStyle)
            .setOrigin(0.5)
            .setInteractive({ useHandCursor: true });
        
        if (!hasSave) {
            resumeButton.setAlpha(0.3);
            resumeButton.disableInteractive();
        }

        newButton.on('pointerdown', () => {
            localStorage.removeItem('lastlight_level');
            this.cameras.main.fadeOut(1000, 0, 0, 0);
            this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                this.scene.start('MainScene', { level: 'level1' });
            });
        });

        resumeButton.on('pointerdown', () => {
            const savedLevel = localStorage.getItem('lastlight_level') || 'level1';
            this.cameras.main.fadeOut(1000, 0, 0, 0);
            this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                this.scene.start('MainScene', { level: savedLevel });
            });
        });

        [newButton, resumeButton].forEach(btn => {
            if (btn.input && btn.input.enabled) {
                btn.on('pointerover', () => btn.setBackgroundColor('#333333'));
                btn.on('pointerout', () => btn.setBackgroundColor('#1a1a1a'));
            }
        });
    }
}

// --- MAIN GAMEPLAY ---
class MainScene extends Phaser.Scene {
    constructor() {
        super('MainScene');
    }

    init(data) {
        this.levelKey = data.level || 'level1';
        this.isTransitioning = false;
        localStorage.setItem('lastlight_level', this.levelKey);
    }

    preload() {
        if (!this.textures.exists('player')) {
            this.load.image('player', 'assets/player.png');
        }
        if (!this.textures.exists('bad1')) {
            this.load.image('bad1', 'assets/bad1.png');
        }
        if (!this.textures.exists('bad2')) {
            this.load.image('bad2', 'assets/bad2.png');
        }
        if (!this.textures.exists('regen')) {
            this.load.image('regen', 'assets/regen.png');
        }
        if (!this.textures.exists('tiles')) {
            this.load.image('tiles', 'tileset_extruded.png');
        }

        const ALL_LEVELS = ['level1', 'level2', 'level3', 'level4'];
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
        if (!this.scene.isActive('UIScene')) {
            this.scene.launch('UIScene');
        }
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
        } else {
            const spawnGlow = this.add.graphics({ x: startX, y: startY });
            spawnGlow.fillStyle(0x22c55e, 0.3);
            spawnGlow.fillEllipse(0, 0, 20, 10);
            spawnGlow.setDepth(2);
        }

        this.player = this.physics.add.sprite(startX, startY, 'player');
        this.player.setPushable(false);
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

        this.enemies = this.physics.add.group();
        const currentNum = parseInt(this.levelKey.replace('level', '')) || 1;
        const maxEnemies = 8 + ((currentNum - 1) * 2);

        const validSpawnTiles = [];
        const cw = this.cameras.main.width / 3;
        const ch = this.cameras.main.height / 3;
        const camRect = new Phaser.Geom.Rectangle(startX - cw / 2, startY - ch / 2, cw, ch);

        const exitObjFind = map.findObject("Positions", obj => obj.name && obj.name.trim() === "PlayerExit");

        groundLayer.forEachTile(tile => {
            if (!tile || tile.index < 0) return;
            if (tile.properties && tile.properties.collides) return;

            let validNeighbors = true;
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    if (dx === 0 && dy === 0) continue;
                    const neighbor = groundLayer.getTileAt(tile.x + dx, tile.y + dy);
                    if (!neighbor || neighbor.index < 0 || (neighbor.properties && neighbor.properties.collides)) {
                        validNeighbors = false;
                        break;
                    }
                }
                if (!validNeighbors) break;
            }
            if (!validNeighbors) return;

            const px = tile.pixelX + tile.width / 2;
            const py = tile.pixelY + tile.height / 2;

            if (spawnPoint) {
                if (Phaser.Math.Distance.Between(px, py, spawnPoint.x, spawnPoint.y) < 5 * 16) return;
            }
            
            if (exitObjFind) {
                const ex = exitObjFind.x + (exitObjFind.width || 16)/2;
                const ey = exitObjFind.y + (exitObjFind.height || 16)/2;
                if (Phaser.Math.Distance.Between(px, py, ex, ey) < 2 * 16) return;
            }

            if (camRect.contains(px, py)) return;

            validSpawnTiles.push({ x: px, y: py });
        });

        Phaser.Utils.Array.Shuffle(validSpawnTiles);
        
        const numToSpawn = Math.min(maxEnemies, validSpawnTiles.length);
        for (let i = 0; i < numToSpawn; i++) {
            const isBad2 = (i === 0) || (Math.random() < 0.10);
            const type = isBad2 ? 'bad2' : 'bad1';
            const pos = validSpawnTiles[i];
            const enemy = this.enemies.create(pos.x, pos.y, type);
            enemy.type = type;
            
            enemy.body.setSize(14, 4);
            enemy.body.setOffset((enemy.width - 14) / 2, enemy.height - 4);
        }

        this.regenPoints = this.physics.add.staticGroup();
        let regenSpawned = 0;
        const maxRegens = currentNum + 1;
        for (let i = numToSpawn; i < validSpawnTiles.length && regenSpawned < maxRegens; i++) {
            const pos = validSpawnTiles[i];
            const regen = this.regenPoints.create(pos.x, pos.y, 'regen');
            regen.body.setSize(6, 3);
            regen.body.setOffset((regen.width - 6) / 2, regen.height - 3);
            regenSpawned++;
        }

        this.physics.add.collider(this.enemies, customColliders);
        this.physics.add.collider(this.enemies, frontWallsLayer);
        this.physics.add.collider(this.enemies, this.player);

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
                    if (currentNum === 4) {
                        localStorage.removeItem('lastlight_level');
                        this.scene.start('EndScene');
                    } else {
                        const nextNum = currentNum + 1;
                        const nextLevel = `level${nextNum}`;
                        localStorage.setItem('lastlight_level', nextLevel);
                        this.scene.start('MainScene', { level: nextLevel });
                    }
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

        window.skipLevel = () => {
            if (this.isTransitioning) return;
            this.isTransitioning = true;
            console.log("Skipping level...");
            
            this.cameras.main.fadeOut(1000, 0, 0, 0);
            this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                const currentNum = parseInt(this.levelKey.replace('level', '')) || 1;
                if (currentNum === 4) {
                    localStorage.removeItem('lastlight_level');
                    this.scene.start('EndScene');
                } else {
                    const nextNum = currentNum + 1;
                    const nextLevel = `level${nextNum}`;
                    localStorage.setItem('lastlight_level', nextLevel);
                    this.scene.start('MainScene', { level: nextLevel });
                }
            });
        };

        console.log("Debug commands available: window.setInfiniteBattery(bool), window.freezeBattery(bool), window.removeDarkness(bool), and window.skipLevel()");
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

            if (this.enemies) {
                this.enemies.getChildren().forEach(enemy => {
                    const dist = Phaser.Math.Distance.Between(enemy.x, enemy.y, this.player.x, this.player.y);
                    if (dist <= 64) { 
                        enemy.knockbackEnd = time + 300; 
                        const angle = Phaser.Math.Angle.Between(this.player.x, this.player.y, enemy.x, enemy.y);
                        enemy.setVelocity(Math.cos(angle) * 150, Math.sin(angle) * 150);
                    }
                });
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

        let drainingEnemiesCount = 0;

        this.enemies.getChildren().forEach(enemy => {
            const dist = Phaser.Math.Distance.Between(enemy.x, enemy.y, this.player.x, this.player.y);
            const distTiles = dist / 16;

            enemy.setDepth(enemy.y > this.player.y ? 16 : 14);

            if (enemy.knockbackEnd && time < enemy.knockbackEnd) {
                if (enemy.body.velocity.x !== 0) {
                    enemy.setFlipX(enemy.body.velocity.x > 0);
                }
                return;
            }

            if (distTiles <= 5) {
                let speed = enemy.type === 'bad2' ? 40 : 25;
                if (distTiles <= 3) {
                    drainingEnemiesCount++;
                    speed = enemy.type === 'bad2' ? 20 : 10;
                    
                    const offset = (Math.random() - 0.5) * 1.5;
                    enemy.setOrigin(0.5 + (offset / enemy.width), 0.5 + (offset / enemy.height));
                    
                    const drainAmount = (enemy.type === 'bad2' ? 2.5 : 1.0) * (delta / 1000);
                    if (!this.isInfiniteBattery && !this.isBatteryFrozen) {
                        this.battery = Math.max(0, this.battery - drainAmount);
                    }
                } else {
                    enemy.setOrigin(0.5, 0.5);
                }
                
                this.physics.moveToObject(enemy, this.player, speed);
                
                if (enemy.body.velocity.x !== 0) {
                    enemy.setFlipX(enemy.body.velocity.x > 0);
                }
            } else {
                enemy.setVelocity(0, 0);
                enemy.setOrigin(0.5, 0.5);
            }
        });

        if (this.regenPoints) {
            let isRegenerating = false;
            this.regenPoints.getChildren().forEach(regen => {
                regen.setDepth(regen.y > this.player.y ? 16 : 14);
                
                const playerTileX = Math.floor(this.player.x / 16);
                const playerTileY = Math.floor(this.player.y / 16);
                const regenTileX = Math.floor(regen.x / 16);
                const regenTileY = Math.floor(regen.y / 16);
                
                if (Math.abs(playerTileX - regenTileX) <= 1 && Math.abs(playerTileY - regenTileY) <= 1) {
                    isRegenerating = true;
                }
            });
            
            if (isRegenerating && !this.isBatteryFrozen) {
                const regenMultiplier = drainingEnemiesCount > 3 ? 2.5 : 1.5;
                const regenAmount = 1.0 * regenMultiplier * (delta / 1000);
                this.battery = Math.min(100, this.battery + regenAmount);
            }
        }

        this.game.events.emit('batteryUpdate', this.battery);

        if (this.battery <= 0 && !this.isTransitioning) {
            this.isTransitioning = true;
            this.cameras.main.fadeOut(500, 0, 0, 0);
            this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                this.scene.start('GameOverScene', { level: this.levelKey });
            });
        }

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

class GameOverScene extends Phaser.Scene {
    constructor() {
        super('GameOverScene');
    }

    init(data) {
        this.levelToRestart = data.level || 'level1';
    }

    create() {
        if (this.scene.isActive('UIScene')) {
            this.scene.stop('UIScene');
        }

        this.cameras.main.fadeIn(500, 0, 0, 0);

        const width = this.cameras.main.width;
        const height = this.cameras.main.height;

        this.add.text(width / 2, height / 2 - 100, 'YOU RAN OUT OF BATTERY', {
            fontFamily: '"Rubik Storm"',
            fontSize: '48px',
            color: '#ff0000',
            align: 'center',
            wordWrap: { width: 700 }
        }).setOrigin(0.5);

        const buttonStyle = {
            fontFamily: '"Rethink Sans"',
            fontSize: '28px',
            color: '#ffffff',
            backgroundColor: '#1a1a1a',
            padding: { x: 30, y: 12 }
        };

        const respawnButton = this.add.text(width / 2, height / 2 + 60, 'RESPAWN', buttonStyle)
            .setOrigin(0.5)
            .setInteractive({ useHandCursor: true });

        const menuButton = this.add.text(width / 2, height / 2 + 140, 'BACK TO MAIN MENU', buttonStyle)
            .setOrigin(0.5)
            .setInteractive({ useHandCursor: true });

        respawnButton.on('pointerdown', () => {
            this.cameras.main.fadeOut(500, 0, 0, 0);
            this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                this.scene.start('MainScene', { level: this.levelToRestart });
            });
        });

        menuButton.on('pointerdown', () => {
            this.cameras.main.fadeOut(500, 0, 0, 0);
            this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                this.scene.start('TitleScene');
            });
        });

        [respawnButton, menuButton].forEach(btn => {
            btn.on('pointerover', () => btn.setBackgroundColor('#333333'));
            btn.on('pointerout', () => btn.setBackgroundColor('#1a1a1a'));
        });
    }
}

class EndScene extends Phaser.Scene {
    constructor() {
        super('EndScene');
    }

    create() {
        if (this.scene.isActive('UIScene')) {
            this.scene.stop('UIScene');
        }

        this.cameras.main.fadeIn(2000, 0, 0, 0);

        const width = this.cameras.main.width;
        const height = this.cameras.main.height;

        this.add.text(width / 2, height / 2 - 120, 'THE END', {
            fontFamily: '"Rubik Storm"',
            fontSize: '80px',
            color: '#ffffff'
        }).setOrigin(0.5);

        const bodyText = "Thank you for playing!\n\nThis game was made for X-Celsior'26's Game Jam\nby The Heritage School team\nby Kabir Mukherjee and Pranay Gupta.";

        this.add.text(width / 2, height / 2 + 60, bodyText, {
            fontFamily: '"Rethink Sans"',
            fontSize: '24px',
            color: '#cccccc',
            align: 'center',
            lineSpacing: 10,
            wordWrap: { width: 600 }
        }).setOrigin(0.5);

        const btn = this.add.text(width / 2, height - 80, 'BACK TO TITLE', {
            fontFamily: '"Rethink Sans"',
            fontSize: '20px',
            color: '#888888',
            backgroundColor: '#111111',
            padding: { x: 20, y: 10 }
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });

        btn.on('pointerdown', () => {
            this.cameras.main.fadeOut(1000, 0, 0, 0);
            this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
                this.scene.start('TitleScene');
            });
        });

        btn.on('pointerover', () => btn.setColor('#ffffff'));
        btn.on('pointerout', () => btn.setColor('#888888'));
    }
}

// --- UI & HUD ---
class UIScene extends Phaser.Scene {
    constructor() {
        super({ key: 'UIScene', active: false });
    }

    preload() {
        this.load.image('icon1', 'assets/1.png');
        this.load.image('icon2', 'assets/2.png');
        this.load.image('icon3', 'assets/3.png');
    }

    create() {
        const baseX = 60;
        const baseY = 80;

        this.add.rectangle(baseX + 6, baseY + 6, 45, 92, 0x000000, 0.6);
        this.add.rectangle(baseX + 6, baseY - 46, 20, 12, 0x000000, 0.6);
        this.add.rectangle(baseX, baseY - 50, 20, 12, 0x1a1a1a);
        this.add.rectangle(baseX, baseY - 50, 12, 8, 0x94a3b8);
        this.add.rectangle(baseX, baseY, 45, 92, 0x1a1a1a);
        this.add.rectangle(baseX, baseY, 35, 82, 0x222222);

        this.batteryFill = this.add.rectangle(baseX, baseY + 41, 30, 78, 0x22c55e).setOrigin(0.5, 1);
        this.add.rectangle(baseX - 10, baseY, 5, 78, 0xffffff, 0.15);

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

// --- CONFIGURATION ---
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
    scene: [TitleScene, MainScene, GameOverScene, EndScene, UIScene]
};

const game = new Phaser.Game(config);
