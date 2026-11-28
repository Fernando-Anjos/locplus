import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ======================================
// GLOBAL VARIABLES
// ======================================

const loader = new GLTFLoader();

const STORAGE_KEY = 'locplus_vehicle_damages';

let pendingPosition = null;
let selectedPhoto = null;
let syncingControls = false;

// Load existing damage records
let damages = [];

try {
    damages = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || '[]'
    );
} catch (error) {
    console.error('Error loading damages:', error);
}

// Both vehicles will be stored here
const vehicles = [];

// ======================================
// INITIALIZE VEHICLES
// ======================================

function initializeVehicle(canvasId) {

    const canvas = document.getElementById(canvasId);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
        45,
        1,
        0.1,
        1000
    );

    const renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: true
    });

    renderer.setPixelRatio(window.devicePixelRatio);

    // Lighting
    const light = new THREE.DirectionalLight(0xffffff, 3);
    light.position.set(5, 5, 5);
    scene.add(light);

    scene.add(new THREE.AmbientLight(0xffffff, 1.5));

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);

    controls.enableDamping = true;
    controls.mouseButtons.RIGHT = null;

    controls.enableRotate = true;

    controls.minPolarAngle = Math.PI / 2;
    controls.maxPolarAngle = Math.PI / 2;

    const vehicle = {
        canvas,
        scene,
        camera,
        renderer,
        controls,
        carModel: null,
        markerSize: 0.05,
        damageMarkers: []
    };

    vehicles.push(vehicle);

    // ======================================
    // LOAD CAR MODEL
    // ======================================

    loader.load(
        './images/polo.glb',

        (gltf) => {

            const car = gltf.scene;

            vehicle.carModel = car;

            scene.add(car);

            car.traverse((child) => {

                if (child.isMesh) {

                    child.material = child.material.clone();
                    child.material.color.set('#eeeeee');

                }

            });

            // Calculate dimensions
            const box = new THREE.Box3().setFromObject(car);

            const center = box.getCenter(new THREE.Vector3());
            const size = box.getSize(new THREE.Vector3());

            vehicle.markerSize =
                Math.max(size.x, size.y, size.z) * 0.012;

            // Center vehicle
            car.position.sub(center);

            // Camera distance
            const maxDimension = Math.max(
                size.x,
                size.y,
                size.z
            );

            camera.position.set(
                maxDimension * 0.8,
                maxDimension * 0.4,
                maxDimension * 0.8
            );

            camera.lookAt(0, 0, 0);

            camera.near = 0.01;
            camera.far = maxDimension * 100;

            camera.updateProjectionMatrix();

            controls.target.set(0, 0, 0);
            controls.update();

            // Load the same damage markers on this vehicle
            damages.forEach(damage => {
                createMarker(vehicle, damage);
            });

            console.log('Vehicle loaded:', canvasId);
            console.log('Dimensions:', size);

        },

        undefined,

        (error) => {
            console.error('Error loading vehicle:', error);
        }
    );

    // ======================================
    // SYNCHRONIZE ROTATION
    // ======================================

    controls.addEventListener('change', () => {

        if (syncingControls) return;

        syncingControls = true;

        vehicles.forEach(otherVehicle => {

            if (otherVehicle === vehicle) return;

            otherVehicle.camera.position.copy(camera.position);

            otherVehicle.controls.target.copy(controls.target);

            otherVehicle.camera.lookAt(
                otherVehicle.controls.target
            );

            otherVehicle.controls.update();

        });

        syncingControls = false;

    });

    // ======================================
    // RIGHT CLICK - REGISTER DAMAGE
    // ======================================

    canvas.addEventListener('contextmenu', (event) => {

        event.preventDefault();

        if (!vehicle.carModel) return;

        const rect = canvas.getBoundingClientRect();

        const mouse = new THREE.Vector2();

        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;

        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        const raycaster = new THREE.Raycaster();

        raycaster.setFromCamera(mouse, camera);

        const hits = raycaster.intersectObject(
            vehicle.carModel,
            true
        );

        // Ignore existing damage markers
        const hit = hits.find(
            item => !item.object.userData.damage
        );

        if (hit) {

            pendingPosition = vehicle.carModel.worldToLocal(
                hit.point.clone()
            );

            openDamageModal();

        }

    });

    // ======================================
    // DOUBLE CLICK - VIEW DAMAGE
    // ======================================

    canvas.addEventListener('dblclick', (event) => {

        if (!vehicle.carModel) return;

        const rect = canvas.getBoundingClientRect();

        const mouse = new THREE.Vector2();

        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;

        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        const raycaster = new THREE.Raycaster();

        raycaster.setFromCamera(mouse, camera);

        const hits = raycaster.intersectObjects(
            vehicle.damageMarkers
        );

        if (hits.length > 0) {

            const damage = hits[0].object.userData.damage;

            showDamageDetails(damage);

        }

    });

    // ======================================
    // RESIZE
    // ======================================

    function resize() {

        const width = canvas.clientWidth;
        const height = canvas.clientHeight;

        if (!width || !height) return;

        renderer.setSize(width, height, false);

        camera.aspect = width / height;
        camera.updateProjectionMatrix();

    }

    window.addEventListener('resize', resize);

    resize();

    return vehicle;
}


// ======================================
// DAMAGE SYSTEM
// ======================================

// Create marker on a specific vehicle
function createMarker(vehicle, damage) {

    if (!vehicle.carModel) return;

    const marker = new THREE.Mesh(

        new THREE.SphereGeometry(
            vehicle.markerSize,
            16,
            16
        ),

        new THREE.MeshBasicMaterial({
            color: 0xff0000,
            depthTest: true
        })

    );

    marker.position.set(
        damage.x,
        damage.y,
        damage.z
    );

    marker.renderOrder = 999;

    marker.userData.damage = damage;

    vehicle.carModel.add(marker);

    vehicle.damageMarkers.push(marker);

}


// ======================================
// REGISTRATION MODAL
// ======================================

function openDamageModal() {

    document.getElementById('modal-title').textContent =
        'Register damage';

    document.getElementById('damage-modal').style.display = 'flex';

    const description = document.getElementById('damage-description');

    description.value = '';
    description.readOnly = false;

    const photo = document.getElementById('damage-photo');

    photo.style.display = 'block';
    photo.value = '';

    const preview = document.getElementById('photo-preview');

    preview.style.display = 'none';
    preview.src = '';

    document.getElementById('save-damage').style.display = 'block';

    selectedPhoto = null;

}


// ======================================
// VIEW DAMAGE DETAILS
// ======================================

function showDamageDetails(damage) {

    document.getElementById('modal-title').textContent =
        'Damage details';

    const description = document.getElementById('damage-description');

    description.value = damage.description;
    description.readOnly = true;

    document.getElementById('damage-photo').style.display = 'none';

    const preview = document.getElementById('photo-preview');

    preview.src = damage.photo || '';

    preview.style.display = damage.photo ? 'block' : 'none';

    document.getElementById('save-damage').style.display = 'none';

    document.getElementById('damage-modal').style.display = 'flex';

}


// ======================================
// CLOSE MODAL
// ======================================

document.getElementById('close-damage').addEventListener('click', () => {

    document.getElementById('damage-modal').style.display = 'none';

    pendingPosition = null;

    selectedPhoto = null;

});


// ======================================
// PHOTO PREVIEW
// ======================================

document.getElementById('damage-photo').addEventListener('change', (event) => {

    const file = event.target.files[0];

    if (!file) return;

    if (!file.type.startsWith('image/')) {
        alert('Please select an image.');
        return;
    }

    const reader = new FileReader();

    reader.onload = () => {

        const image = new Image();

        image.onload = () => {

            const maxSize = 1000;

            const scale = Math.min(
                1,
                maxSize / Math.max(image.width, image.height)
            );

            const canvas = document.createElement('canvas');

            canvas.width = Math.round(image.width * scale);
            canvas.height = Math.round(image.height * scale);

            const context = canvas.getContext('2d');

            context.drawImage(
                image,
                0,
                0,
                canvas.width,
                canvas.height
            );

            selectedPhoto = canvas.toDataURL('image/jpeg', 0.75);

            const preview = document.getElementById('photo-preview');

            preview.src = selectedPhoto;
            preview.style.display = 'block';

        };

        image.src = reader.result;

    };

    reader.readAsDataURL(file);

});


// ======================================
// SAVE DAMAGE
// ======================================

document.getElementById('save-damage').addEventListener('click', () => {

    if (!pendingPosition) return;

    const description = document.getElementById('damage-description').value.trim();

    if (!description) {
        alert('Please describe the damage.');
        return;
    }

    if (!selectedPhoto) {
        alert('Please select a photograph.');
        return;
    }

    const damage = {

        id: Date.now(),

        description,

        x: pendingPosition.x,
        y: pendingPosition.y,
        z: pendingPosition.z,

        photo: selectedPhoto

    };

    damages.push(damage);

    try {

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(damages)
        );

    } catch (error) {

        damages.pop();

        console.error(error);

        alert('Storage is full. Try a smaller photograph.');

        return;

    }

    // Create the same marker on BOTH vehicles
    vehicles.forEach(vehicle => {
        createMarker(vehicle, damage);
    });

    document.getElementById('damage-modal').style.display = 'none';

    pendingPosition = null;
    selectedPhoto = null;

    console.log('Damage saved:', damage);

});


// ======================================
// START BOTH VEHICLES
// ======================================

initializeVehicle('car-model-retirada');

initializeVehicle('car-model-devolucao');


// ======================================
// ANIMATION
// ======================================

function animate() {

    requestAnimationFrame(animate);

    vehicles.forEach(vehicle => {

        vehicle.controls.update();

        vehicle.renderer.render(
            vehicle.scene,
            vehicle.camera
        );

    });

}

animate();