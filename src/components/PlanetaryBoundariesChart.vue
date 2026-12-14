<script setup lang="ts">
import BoundariesChart from "@/lib/charts/BoundariesChart";
import { PLANETARY_BOUNDARY_LIMITS } from "@/lib/constants";
import { useOnResize } from "@/lib/use-on-resize";
import { onMounted, ref, watch } from "vue";
import PlaceholderSvg from "./PlaceholderSvg.vue";
import MissingDataOverlay from "./MissingDataOverlay.vue";
import DownloadableSvg from "@/components/DownloadableSvg.vue";

const props = defineProps<{
  data: number[];
  dietMissing: boolean;
}>();

const el = ref<HTMLDivElement | null>();

const pickData = (data: number[]) => [
  {
    value: (data[0] || 0) / PLANETARY_BOUNDARY_LIMITS.co2e,
    axis: "Carbon footprint",
  },
  {
    value: (data[10] || 0) / PLANETARY_BOUNDARY_LIMITS.land,
    axis: "Cropland use",
  },
  {
    value: (data[11] || 0) / PLANETARY_BOUNDARY_LIMITS.n,
    axis: "New N use",
  },
  {
    value: (data[12] || 0) / PLANETARY_BOUNDARY_LIMITS.p,
    axis: "New P use",
  },
  {
    value: (data[13] || 0) / PLANETARY_BOUNDARY_LIMITS.h2o,
    axis: "Water",
  },
  {
    value: (data[15] || 0) / PLANETARY_BOUNDARY_LIMITS.biodiversity,
    axis: "Biodiversity impact",
  },
];

const drawChart = () => {
  if (!el.value) return;
  if (props.dietMissing) return;

  // Standard values
  const svg = el.value.querySelector("svg");
  if (svg) {
    el.value.removeChild(svg);
  }

  const rect = el.value.getBoundingClientRect();
  const width = Math.floor(rect.width);
  const height = width; // Square

  const fontSize = width < 450 ? "3vmin" : "16px";

  const data = pickData(props.data);
  const pad = Math.max(32, width / 3);
  const maxLabelPadding = pad / 2 - 16;
  const labelPadding = Math.min(maxLabelPadding, 50);
  BoundariesChart(el.value, data, {
    width,
    height,
    fontSize,
    labelPadding,
    padding: { top: pad, right: pad, bottom: pad, left: pad },
  });
};

useOnResize(drawChart);
watch(() => props.data, drawChart);

onMounted(drawChart);
</script>

<template>
  <DownloadableSvg filename="planetary-boundaries-chart" mode="svg">
    <div class="planetary-boundaries-chart" ref="el">
      <PlaceholderSvg :aspect-ratio="1" />
      <MissingDataOverlay :show="props.dietMissing">
        No default diet data available for Poland.
      </MissingDataOverlay>
    </div>
  </DownloadableSvg>
</template>

<style lang="scss" scoped>
@use "../styles/constants";

.planetary-boundaries-chart {
  position: relative;
  overflow: hidden;

  &::before,
  &::after {
    content: "";
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    position: absolute;
    pointer-events: none;
    z-index: 1;
  }

  &::before {
    box-shadow: inset 0 0 1.5em 1em constants.$background;
  }
  &::after {
    box-shadow: 0 0 0 20em constants.$background;
  }
}
</style>
