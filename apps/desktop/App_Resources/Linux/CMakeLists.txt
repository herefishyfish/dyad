cmake_minimum_required(VERSION 3.18)
project(dyad_linux_bridge C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS ON)

find_package(PkgConfig REQUIRED)
pkg_check_modules(GTK4 REQUIRED IMPORTED_TARGET gtk4)
pkg_check_modules(GIO_UNIX REQUIRED IMPORTED_TARGET gio-unix-2.0)
find_package(Threads REQUIRED)

add_library(dyad_linux_bridge SHARED
    src/dyad_linux_bridge.c
)

set(DYAD_CORE_INCLUDE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../../../crates/dyad-core/include" CACHE PATH "Path to crates/dyad-core/include")

target_include_directories(dyad_linux_bridge
    PUBLIC
        ${CMAKE_CURRENT_SOURCE_DIR}/src
        ${DYAD_CORE_INCLUDE_DIR}
)

target_link_libraries(dyad_linux_bridge
    PRIVATE
        PkgConfig::GTK4
        PkgConfig::GIO_UNIX
        Threads::Threads
        ${CMAKE_DL_LIBS}
)

target_compile_options(dyad_linux_bridge PRIVATE
    -Wall
    -Wextra
    -Wno-unused-parameter
)

set_target_properties(dyad_linux_bridge PROPERTIES
    BUILD_RPATH "$ORIGIN"
    INSTALL_RPATH "$ORIGIN"
    OUTPUT_NAME "dyad_linux_bridge"
)
