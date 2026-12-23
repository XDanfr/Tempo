import React from "react";
import { Composition } from "remotion";
import { ReleaseReel } from "./compositions/ReleaseReel";
import { FeatureSpotlightReel } from "./compositions/FeatureSpotlightReel";
import { CarouselSlide } from "./compositions/CarouselSlide";
import {
  CarouselDeckPropsSchema,
  FeatureSpotlightPropsSchema,
  ReleaseReelPropsSchema,
} from "./schemas/campaign";
import defaultReleaseCampaign from "../campaigns/v0.8.2-release.json";
import defaultSpotlightCampaign from "../campaigns/feature-chat-pins.json";
import defaultCarouselCampaign from "../campaigns/carousel-v0.8.2.json";

const parsedRelease = ReleaseReelPropsSchema.parse(defaultReleaseCampaign);
const parsedSpotlight = FeatureSpotlightPropsSchema.parse(defaultSpotlightCampaign);
const parsedCarousel = CarouselDeckPropsSchema.parse(defaultCarouselCampaign);

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="ReleaseReel"
        component={ReleaseReel}
        schema={ReleaseReelPropsSchema}
        defaultProps={parsedRelease}
        durationInFrames={450}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="ReleaseReel60"
        component={ReleaseReel}
        schema={ReleaseReelPropsSchema}
        defaultProps={parsedRelease}
        durationInFrames={900}
        fps={60}
        width={1080}
        height={1920}
      />
      <Composition
        id="FeatureSpotlightReel"
        component={FeatureSpotlightReel}
        schema={FeatureSpotlightPropsSchema}
        defaultProps={parsedSpotlight}
        durationInFrames={300}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="FeatureSpotlightReel60"
        component={FeatureSpotlightReel}
        schema={FeatureSpotlightPropsSchema}
        defaultProps={parsedSpotlight}
        durationInFrames={600}
        fps={60}
        width={1080}
        height={1920}
      />
      <Composition
        id="CarouselSlide"
        component={CarouselSlide}
        schema={CarouselDeckPropsSchema}
        defaultProps={parsedCarousel}
        durationInFrames={Math.max(1, parsedCarousel.slides.length)}
        fps={30}
        width={1080}
        height={1350}
      />
    </>
  );
};
