"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createApp } = require("../app");
const { loadConfig } = require("../lib/config");
const { plainTextToSafeHtml, sanitizeHtmlAllowlist, slugify, makeExcerpt } = require("../lib/security");

/**
 * Seeds sample published articles, images, and a threaded discussion into the configured DB.
 * Uses existing repository images so previews look crisp immediately.
 */
async function seed(options = {}) {
  const config = options.config || loadConfig();
  const { db, storage } = options.context || createApp({ config });

  await db.ensureSeedCategories();

  const imgRoot = path.join(config.rootDir, "img");
  const sampleSpecs = [
    {
      title: "Guwahati Airport Terminal Roof Geometry & Modular BIM Coordination",
      category: "Technology & Innovation",
      categorySlug: "technology-innovation",
      authorName: "Deepak Kumar",
      authorEmail: "deepak.kumar8@shapoorji.com",
      imageFiles: ["Guwahati Airport.jpg", "Aviation header.jpg"],
      shortDescription: "How federated BIM models helped coordinate long-span roof trusses, skylights, and MEP risers across the new LGBI integrated terminal.",
      content: [
        "## Overview",
        "The New Integrated Terminal Building at Lokpriya Gopinath Bordoloi International Airport brings together signature origami-inspired roof geometry with high-volume passenger flow requirements.",
        "## Key Engineering Lessons",
        "- Federated clash detection ran weekly between structural steel, facade, and baggage handling teams.",
        "- Pre-fabricated roof modules shortened high-level crane installation cycles during monsoon windows.",
        "- Digital snag tracking cut rework turnaround time significantly before commissioning.",
        "Together, these practices created a repeatable playbook for future aviation Design & Build deliveries."
      ].join("\n\n")
    },
    {
      title: "Achieving Zero-Incident Lifting Operations on High-Bay Terminals",
      category: "Safety & Quality",
      categorySlug: "safety-quality",
      authorName: "Site Safety Team",
      authorEmail: "safety.dnb@shapoorji.com",
      imageFiles: ["Veer savarkar airport.jpg"],
      shortDescription: "Practical crane-lift checklists, exclusion-zone zoning, and wind-speed stop-work thresholds applied across island and coastal terminals.",
      content: [
        "High-bay terminal construction demands tight coordination whenever heavy truss assemblies are rigged overhead.",
        "- Dedicated lift plans were signed off 48 hours prior to every critical pick.",
        "- Continuous anemometer logs paused lifts automatically at threshold gusts.",
        "- Daily toolbox briefings kept every rigger and signalman aligned on hand-signal protocols."
      ].join("\n\n")
    },
    {
      title: "Sustainable Daylight & Thermal Envelope Strategies in Modern Airports",
      category: "Sustainability",
      categorySlug: "sustainability",
      authorName: "Design & Build Studio",
      authorEmail: "sustainability.dnb@shapoorji.com",
      imageFiles: ["leh airport.jpeg"],
      shortDescription: "Balancing natural daylight harvesting with high-performance glazing and passive thermal comfort across extreme Indian climates.",
      content: [
        "From humid coastal regions to high-altitude cold deserts, airport envelopes must balance daylight quality with strict HVAC energy targets.",
        "By modeling solar gain across seasonal extremes early in Design & Build tenders, our teams achieved lower peak cooling loads and brighter concourses."
      ].join("\n\n")
    }
  ];

  const created = [];
  for (const spec of sampleSpecs) {
    const blogId = await db.nextBlogId();
    const slug = `${slugify(spec.title)}-${blogId.toLowerCase()}`;
    const existing = await db.getBlogBySlug(slug);
    if (existing) continue;

    const now = new Date(Date.now() - created.length * 86400000).toISOString();
    const emp = await db.upsertEmployee({ email: spec.authorEmail, name: spec.authorName });

    const imageDocs = [];
    for (let i = 0; i < spec.imageFiles.length; i += 1) {
      const fName = spec.imageFiles[i];
      const fPath = path.join(imgRoot, fName);
      if (!fs.existsSync(fPath)) continue;
      const buf = fs.readFileSync(fPath);
      if (buf.length > config.maxImageBytes) continue;
      const ext = fName.toLowerCase().endsWith(".png") ? "png" : "jpg";
      const mimeType = ext === "png" ? "image/png" : "image/jpeg";
      const stored = await storage.saveImage({ blogId, buffer: buf, mimeType, ext });
      imageDocs.push({
        imageId: stored.imageId,
        blogId,
        imageUrl: stored.imageUrl,
        storageKey: stored.storageKey,
        fileName: fName,
        mimeType,
        fileSize: buf.length,
        caption: `${spec.title} — photo ${i + 1}`,
        altText: spec.title,
        displayOrder: i,
        createdAt: now
      });
    }

    const blog = {
      blogId,
      slug,
      title: spec.title,
      category: spec.category,
      categorySlug: spec.categorySlug,
      excerpt: makeExcerpt(spec.shortDescription, 220),
      content: spec.content,
      contentHtml: sanitizeHtmlAllowlist(plainTextToSafeHtml(spec.content)),
      authorId: emp.id,
      authorEmail: emp.email,
      authorName: emp.name,
      coverImageUrl: imageDocs[0]?.imageUrl || null,
      status: "PUBLISHED",
      publishedAt: now,
      createdAt: now,
      updatedAt: now
    };
    await db.createBlog(blog);
    if (imageDocs.length) await db.addBlogImages(imageDocs);

    if (created.length === 0) {
      const c1 = await db.createComment({
        blogId,
        parentId: null,
        employeeId: emp.id,
        employeeName: "Rohan Deshmukh",
        employeeEmail: "rohan.deshmukh@shapoorji.com",
        content: "Great documentation of the weekly BIM clash coordination workflow — very useful reference for our upcoming tender.",
        clientRequestId: "seed-c1"
      });
      await db.createComment({
        blogId,
        parentId: c1.id,
        employeeId: emp.id,
        employeeName: spec.authorName,
        employeeEmail: spec.authorEmail,
        content: "Thanks Rohan! Feel free to reach out if your team wants the clash-matrix checklist template.",
        clientRequestId: "seed-c2"
      });
    }

    created.push(blog);
  }

  return created;
}

if (require.main === module) {
  seed()
    .then((items) => {
      console.log(`[Seed] Created ${items.length} sample blog article(s).`);
      process.exit(0);
    })
    .catch((err) => {
      console.error("[Seed Error]", err);
      process.exit(1);
    });
}

module.exports = { seed };
