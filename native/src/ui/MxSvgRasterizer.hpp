#pragma once

#include <QByteArray>
#include <QImage>

namespace mx {

class MxSvgRasterizer {
public:
    static MxSvgRasterizer& instance();
    bool isAvailable() const { return m_ready; }
    QImage rasterize(const QByteArray& svgUtf8, int width, int height) const;

private:
    MxSvgRasterizer();

    struct RsvgDim {
        int width;
        int height;
        double em;
        double ex;
    };

    void* m_rsvgLib {nullptr};
    void* m_cairoLib {nullptr};
    void* m_gobjLib {nullptr};
    bool m_ready {false};

    using NewFromDataFn = void* (*)(const unsigned char*, std::size_t, void**);
    using GetDimFn = void (*)(void*, RsvgDim*);
    using RenderCairoFn = int (*)(void*, void*);
    using UnrefFn = void (*)(void*);
    using CairoSurfFn = void* (*)(unsigned char*, int, int, int, int);
    using CairoCreateFn = void* (*)(void*);
    using CairoScaleFn = void (*)(void*, double, double);
    using CairoDestroyFn = void (*)(void*);
    using CairoSurfDestroyFn = void (*)(void*);

    NewFromDataFn fn_new_from_data {nullptr};
    GetDimFn fn_get_dimensions {nullptr};
    RenderCairoFn fn_render_cairo {nullptr};
    UnrefFn fn_g_object_unref {nullptr};
    CairoSurfFn fn_cairo_surface_for_data {nullptr};
    CairoCreateFn fn_cairo_create {nullptr};
    CairoScaleFn fn_cairo_scale {nullptr};
    CairoDestroyFn fn_cairo_destroy {nullptr};
    CairoSurfDestroyFn fn_cairo_surface_destroy {nullptr};
};

} // namespace mx
