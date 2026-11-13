import { useMemo, useCallback } from "react";

/**
 * Helper trích xuất String ID an toàn từ Object hoặc String ID
 */
export const getRefId = (ref) => {
  if (!ref) return "";
  if (typeof ref === "object") return String(ref._id || ref.id || "");
  return String(ref);
};

/**
 * Custom Hook: useCascadingFilter
 * Cung cấp logic lọc thông minh phân cấp 2 chiều và tự động đồng bộ (Auto-sync)
 * cho mọi module trong hệ thống Greenhouse V2.
 */
export default function useCascadingFilter({
  greenhouses = [],
  beds = [],
  cropCycles = [],
  crops = [],
  filters = {},
  onChange,
}) {
  const {
    greenhouseId = "all",
    bedId = "all",
    cropCycleId = "all",
    cropName = "all",
    cropId = "all",
  } = filters;

  /**
   * Helper lấy tên cây trồng từ ref hoặc ID
   */
  const getCropName = useCallback(
    (cropRef) => {
      if (!cropRef) return "";
      if (typeof cropRef === "object" && cropRef.name) return cropRef.name;
      const str = String(cropRef);
      const found = crops.find((c) => String(c._id || c.id) === str);
      return found ? found.name : str;
    },
    [crops]
  );

  /**
   * 1. DANH SÁCH LUỐNG HỢP LỆ (Lọc theo Nhà kính)
   */
  const availableBeds = useMemo(() => {
    if (greenhouseId && greenhouseId !== "all") {
      return beds.filter((b) => getRefId(b.greenhouse) === String(greenhouseId));
    }
    return beds;
  }, [beds, greenhouseId]);

  /**
   * 2. DANH SÁCH VỤ MÙA HỢP LỆ (Lọc theo Luống / Nhà kính)
   */
  const availableCropCycles = useMemo(() => {
    if (bedId && bedId !== "all") {
      return cropCycles.filter((c) => getRefId(c.bed) === String(bedId));
    }
    if (greenhouseId && greenhouseId !== "all") {
      return cropCycles.filter((c) => getRefId(c.greenhouse) === String(greenhouseId));
    }
    return cropCycles;
  }, [cropCycles, bedId, greenhouseId]);

  /**
   * 4. DANH SÁCH CÂY TRỒNG HỢP LỆ (Lọc theo Vụ trồng hoặc Nhà kính / Luống)
   */
  const availableCrops = useMemo(() => {
    // Nếu đã chọn Vụ trồng cụ thể -> Chỉ hiển thị đúng cây của vụ đó
    if (cropCycleId && cropCycleId !== "all") {
      const selectedCycle = cropCycles.find(
        (c) => String(c._id || c.id) === String(cropCycleId)
      );
      if (selectedCycle) {
        const cName = getCropName(selectedCycle.crop);
        if (cName) {
          const matched = crops.find(
            (cr) => cr.name?.toLowerCase() === cName.toLowerCase()
          );
          return matched ? [matched] : [{ _id: cName, name: cName }];
        }
      }
    }

    // Nếu đã chọn Luống cụ thể
    if (bedId && bedId !== "all") {
      const targetBed = beds.find((b) => String(b._id || b.id) === String(bedId));
      if (targetBed && Array.isArray(targetBed.crops) && targetBed.crops.length > 0) {
        const bedCropNames = targetBed.crops.map((cr) =>
          typeof cr === "object" ? cr.name?.toLowerCase() : String(cr).toLowerCase()
        );
        const matched = crops.filter((cr) =>
          bedCropNames.includes(cr.name?.toLowerCase())
        );
        if (matched.length > 0) return matched;
      }
    }

    // Nếu đã chọn Nhà kính
    if (greenhouseId && greenhouseId !== "all") {
      const validNames = new Set();
      availableCropCycles.forEach((c) => {
        const name = getCropName(c.crop);
        if (name) validNames.add(name.toLowerCase());
      });

      availableBeds.forEach((b) => {
        if (Array.isArray(b.crops)) {
          b.crops.forEach((cr) => {
            const name = typeof cr === "object" ? cr.name : cr;
            if (name) validNames.add(String(name).toLowerCase());
          });
        }
      });

      if (validNames.size > 0) {
        const matched = crops.filter((cr) =>
          validNames.has(cr.name?.toLowerCase())
        );
        return matched.length > 0 ? matched : crops;
      }
    }

    return crops;
  }, [
    crops,
    cropCycles,
    availableCropCycles,
    availableBeds,
    greenhouseId,
    bedId,
    cropCycleId,
    beds,
    getCropName,
  ]);

  /**
   * HANDLER: Thay đổi Nhà kính (Downstream Reset)
   */
  const handleGreenhouseChange = useCallback(
    (newGhId) => {
      const nextFilters = {
        ...filters,
        greenhouseId: newGhId,
      };

      if (newGhId !== "all") {
        // Kiểm tra Luống
        const validBeds = beds.filter(
          (b) => getRefId(b.greenhouse) === String(newGhId)
        );
        if (
          filters.bedId !== "all" &&
          !validBeds.some((b) => String(b._id || b.id) === String(filters.bedId))
        ) {
          nextFilters.bedId = "all";
        }

        // Kiểm tra Vụ trồng
        const validCycles = cropCycles.filter(
          (c) => getRefId(c.greenhouse) === String(newGhId)
        );
        if (
          filters.cropCycleId !== "all" &&
          !validCycles.some(
            (c) => String(c._id || c.id) === String(filters.cropCycleId)
          )
        ) {
          nextFilters.cropCycleId = "all";
        }

        // Kiểm tra Cây trồng
        const validCropNames = new Set();
        validCycles.forEach((c) => {
          const name = getCropName(c.crop);
          if (name) validCropNames.add(name.toLowerCase());
        });
        validBeds.forEach((b) => {
          if (Array.isArray(b.crops)) {
            b.crops.forEach((cr) => {
              const name = typeof cr === "object" ? cr.name : cr;
              if (name) validCropNames.add(String(name).toLowerCase());
            });
          }
        });

        if (
          filters.cropName !== "all" &&
          validCropNames.size > 0 &&
          !validCropNames.has(filters.cropName?.toLowerCase())
        ) {
          nextFilters.cropName = "all";
        }
      }

      onChange(nextFilters);
    },
    [filters, beds, cropCycles, onChange, getCropName]
  );

  /**
   * HANDLER: Thay đổi Luống (Auto-sync Nhà kính)
   */
  const handleBedChange = useCallback(
    (newBedId) => {
      const nextFilters = {
        ...filters,
        bedId: newBedId,
      };

      if (newBedId !== "all") {
        const foundBed = beds.find(
          (b) => String(b._id || b.id) === String(newBedId)
        );
        if (foundBed) {
          const ghId = getRefId(foundBed.greenhouse);
          if (ghId) nextFilters.greenhouseId = ghId;
        }
      }

      onChange(nextFilters);
    },
    [filters, beds, onChange]
  );

  /**
   * HANDLER: Thay đổi Vụ trồng (Auto-sync Nhà kính, Luống & Cây trồng)
   */
  const handleCropCycleChange = useCallback(
    (newCycleId) => {
      const nextFilters = {
        ...filters,
        cropCycleId: newCycleId,
      };

      if (newCycleId !== "all") {
        const foundCycle = cropCycles.find(
          (c) => String(c._id || c.id) === String(newCycleId)
        );
        if (foundCycle) {
          const ghId = getRefId(foundCycle.greenhouse);
          const bId = getRefId(foundCycle.bed);
          if (ghId) nextFilters.greenhouseId = ghId;
          if (bId) nextFilters.bedId = bId;

          const cName = getCropName(foundCycle.crop);
          if (cName) nextFilters.cropName = cName;
        }
      }

      onChange(nextFilters);
    },
    [filters, cropCycles, onChange, getCropName]
  );

  /**
   * HANDLER: Thay đổi Cây trồng
   */
  const handleCropChange = useCallback(
    (newCropName) => {
      onChange({
        ...filters,
        cropName: newCropName,
      });
    },
    [filters, onChange]
  );

  /**
   * HANDLER: Xóa toàn bộ bộ lọc
   */
  const resetAllFilters = useCallback(() => {
    onChange({
      ...filters,
      greenhouseId: "all",
      bedId: "all",
      cropCycleId: "all",
      cropName: "all",
      cropId: "all",
    });
  }, [filters, onChange]);

  /**
   * TẠO DANH SÁCH BREADCRUMBS PHỤC VỤ HIỂN THỊ CHIPS
   */
  const activeBreadcrumbs = useMemo(() => {
    const crumbs = [];

    if (greenhouseId && greenhouseId !== "all") {
      const gh = greenhouses.find(
        (g) => String(g._id || g.id) === String(greenhouseId)
      );
      crumbs.push({
        key: "greenhouseId",
        label: gh?.name ? `🏛️ ${gh.name}` : `🏛️ Nhà kính`,
        onRemove: () => handleGreenhouseChange("all"),
      });
    }

    if (bedId && bedId !== "all") {
      const bed = beds.find((b) => String(b._id || b.id) === String(bedId));
      crumbs.push({
        key: "bedId",
        label: bed?.name ? `🌱 ${bed.name}` : `🌱 Luống`,
        onRemove: () => handleBedChange("all"),
      });
    }

    if (cropCycleId && cropCycleId !== "all") {
      const cycle = cropCycles.find(
        (c) => String(c._id || c.id) === String(cropCycleId)
      );
      crumbs.push({
        key: "cropCycleId",
        label: cycle?.name ? `📅 ${cycle.name}` : `📅 Vụ mùa`,
        onRemove: () => handleCropCycleChange("all"),
      });
    }

    if (cropName && cropName !== "all") {
      crumbs.push({
        key: "cropName",
        label: `🍅 ${cropName}`,
        onRemove: () => handleCropChange("all"),
      });
    }

    return crumbs;
  }, [
    greenhouseId,
    bedId,
    cropCycleId,
    cropName,
    greenhouses,
    beds,
    cropCycles,
    handleGreenhouseChange,
    handleBedChange,
    handleCropCycleChange,
    handleCropChange,
  ]);

  return {
    availableBeds,
    availableCropCycles,
    availableCrops,
    handleGreenhouseChange,
    handleBedChange,
    handleCropCycleChange,
    handleCropChange,
    resetAllFilters,
    activeBreadcrumbs,
    getCropName,
  };
}
