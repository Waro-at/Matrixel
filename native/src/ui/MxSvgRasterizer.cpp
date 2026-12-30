#include "ui/MxSvgRasterizer.hpp"

#include <dlfcn.h>

namespace mx {

MxSvgRasterizer& MxSvgRasterizer::instance() {
    static MxSvgRasterizer s;
    return s;
}

MxSvgRasterizer::MxSvgRasterizer() {
    m_rsvgLib = dlopen("librsvg-2.so.2", RTLD_LAZY | RTLD_LOCAL);
    m_cairoLib = dlopen("libcairo.so.2", RTLD_LAZY | RTLD_LOCAL);
    m_gobjLib = dlopen("libgobject-2.0.so.0", RTLD_LAZY | RTLD_LOCAL);
    if (!m_rsvgLib || !m_cairoLib || !m_gobjLib) return;

    fn_new_from_data = reinterpret_cast<NewFromDataFn>(dlsym(m_rsvgLib, "rsvg_handle_new_from_data"));
    fn_get_dimensions = reinterpret_cast<GetDimFn>(dlsym(m_rsvgLib, "rsvg_handle_get_dimensions"));
    fn_render_cairo = reinterpret_cast<RenderCairoFn>(dlsym(m_rsvgLib, "rsvg_handle_render_cairo"));
    fn_g_object_unref = reinterpret_cast<UnrefFn>(dlsym(m_gobjLib, "g_object_unref"));
    fn_cairo_surface_for_data = reinterpret_cast<CairoSurfFn>(dlsym(m_cairoLib, "cairo_image_surface_create_for_data"));
    fn_cairo_create = reinterpret_cast<CairoCreateFn>(dlsym(m_cairoLib, "cairo_create"));
    fn_cairo_scale = reinterpret_cast<CairoScaleFn>(dlsym(m_cairoLib, "cairo_scale"));
    fn_cairo_destroy = reinterpret_cast<CairoDestroyFn>(dlsym(m_cairoLib, "cairo_destroy"));
    fn_cairo_surface_destroy = reinterpret_cast<CairoSurfDestroyFn>(dlsym(m_cairoLib, "cairo_surface_destroy"));

    m_ready = fn_new_from_data && fn_get_dimensions && fn_render_cairo && fn_g_object_unref
           && fn_cairo_surface_for_data && fn_cairo_create && fn_cairo_scale
           && fn_cairo_destroy && fn_cairo_surface_destroy;
}

QImage MxSvgRasterizer::rasterize(const QByteArray& svgUtf8, int width, int height) const {
    if (!m_ready || svgUtf8.isEmpty() || width <= 0 || height <= 0) return {};
    void* err = nullptr;
    void* handle = fn_new_from_data(reinterpret_cast<const unsigned char*>(svgUtf8.constData()),
                                    static_cast<std::size_t>(svgUtf8.size()), &err);
    if (!handle) return {};

    QImage img(width, height, QImage::Format_ARGB32_Premultiplied);
    img.fill(Qt::transparent);

    void* surf = fn_cairo_surface_for_data(img.bits(), 0, width, height, img.bytesPerLine());
    if (surf) {
        void* cr = fn_cairo_create(surf);
        if (cr) {
            RsvgDim dim {width, height, 0.0, 0.0};
            fn_get_dimensions(handle, &dim);
            if (dim.width > 0 && dim.height > 0) {
                fn_cairo_scale(cr, static_cast<double>(width) / dim.width,
                                   static_cast<double>(height) / dim.height);
            }
            fn_render_cairo(handle, cr);
            fn_cairo_destroy(cr);
        }
        fn_cairo_surface_destroy(surf);
    }
    fn_g_object_unref(handle);
    return img;
}

} // namespace mx
