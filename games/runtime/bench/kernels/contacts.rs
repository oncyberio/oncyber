// Independent kernels over prepacked integer columns. Bounds in README.md.
#![no_std]

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const CAPACITY: usize = 4096;
static mut DATA: [i32; 4 * CAPACITY] = [0; 4 * CAPACITY];
static mut HITS: [u8; CAPACITY] = [0; CAPACITY];

#[no_mangle]
pub extern "C" fn input() -> *mut i32 {
    (&raw mut DATA).cast()
}

#[no_mangle]
pub extern "C" fn output() -> *mut u8 {
    (&raw mut HITS).cast()
}

#[no_mangle]
pub extern "C" fn near(x: i32, z: i32) -> i32 {
    (((x * x) as u32 + (z * z) as u32) < 700 * 700) as i32
}

#[no_mangle]
pub extern "C" fn swept(x: i32, z: i32, u: i32, v: i32) -> i32 {
    if x.abs() >= 1200 || z.abs() >= 1200 {
        return 0;
    }
    let projection = -(x * u + z * v);
    if projection <= 0 {
        return near(x, z);
    }
    let length2 = u * u + v * v;
    if projection >= length2 {
        return near(x + u, z + v);
    }
    let area = i64::from(x * v - z * u);
    (area * area < 700 * 700 * i64::from(length2)) as i32
}

// Single-threaded Wasm. DATA and HITS are disjoint fixed-size arrays.
// Bounds below cover all indices. There are no callbacks into the host.
#[no_mangle]
pub extern "C" fn many_near(offset: usize, n: usize) {
    if n > CAPACITY || offset > 4 * CAPACITY - 2 * n {
        return;
    }
    unsafe {
        let a = input().add(offset);
        for i in 0..n {
            HITS[i] = near(*a.add(i), *a.add(n + i)) as u8;
        }
    }
}

#[no_mangle]
pub extern "C" fn many_swept(offset: usize, n: usize) {
    if n > CAPACITY || offset > 4 * CAPACITY - 4 * n {
        return;
    }
    unsafe {
        let a = input().add(offset);
        for i in 0..n {
            HITS[i] = swept(
                *a.add(i),
                *a.add(n + i),
                *a.add(2 * n + i),
                *a.add(3 * n + i),
            ) as u8;
        }
    }
}
